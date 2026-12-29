"""Build anonymous, sufficient counts for all supported policy thresholds."""

import csv
import gzip
import hashlib
import json
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

import duckdb
from geonamescache import GeonamesCache

SOURCE = Path("data/logins.parquet")
OUT = Path("artifacts")


# Only one canonical name within a country is eligible. Never break a tie by population.
def gazetteer(db, cities):
    db.execute(
        """create temp table gazetteer(id int, country varchar, city varchar, lat double, lon double)"""
    )
    # Bulk-load in one pass without a dataframe dependency.
    with TemporaryDirectory() as temp:
        path = Path(temp) / "cities.csv"
        with path.open("w", encoding="utf-8", newline="") as f:
            csv.writer(f).writerows(
                (c["geonameid"], c["countrycode"], c["name"], c["latitude"], c["longitude"])
                for c in cities
            )
        db.execute(
            """insert into gazetteer select * from read_csv(?, header=false, auto_detect=false,
            columns={'id':'INT','country':'VARCHAR','city':'VARCHAR','lat':'DOUBLE','lon':'DOUBLE'})""",
            [str(path)],
        )
    db.execute("""create temp table places as
      select country, lower(trim(city)) as city_key, count(*) as matches,
             min(id) as id, min(lat) as lat, min(lon) as lon
      from gazetteer group by 1,2""")


def prepare(db, shards):
    db.execute(f"""create temp table events as
        select hash(uid) % {shards} as shard, uid, ts, event_id, e.country, device, ato,
          case when e.city is null or e.country is null then 'missing'
               when g.matches is null then 'unmatched'
               when g.matches > 1 then 'ambiguous' else 'matched' end as geo,
          if(g.matches=1, g.id, null) as place
        from logins e left join places g
        on e.country=g.country and lower(trim(e.city))=g.city_key
        order by shard""")
    db.execute("""create temp table obs(day date, reason varchar, speed smallint,
      novelty tinyint, origin int, destination int, ato bool)""")


def history(db, shard):
    # Keep all of one account together. Strictly earlier first occurrences only.
    db.execute(
        """
    insert into obs
    with marked as (
      select *, count(*) over(partition by uid, ts) as simultaneous,
        min(ts) over(partition by uid, country) as first_country,
        min(ts) over(partition by uid, device) as first_device
      from events where shard=?
    ), ordered as (
      select *, lag(ts) over w as prior_ts, lag(place) over w as origin,
        lag(geo) over w as prior_geo, lag(simultaneous) over w as prior_n
      from marked window w as (partition by uid order by ts, event_id)
    ), travel as (
      select o.*,
        case when simultaneous > 1 or prior_n > 1 then 'tie'
             when prior_ts is null then 'first'
             when geo != 'matched' then geo
             when prior_geo != 'matched' then prior_geo
             else 'measured' end as reason,
        12742.0 * asin(sqrt(least(1.0,
          pow(sin(radians(b.lat-a.lat)/2),2)
          +cos(radians(a.lat))*cos(radians(b.lat))*pow(sin(radians(b.lon-a.lon)/2),2)
        ))) as km
      from ordered o left join gazetteer a on o.origin=a.id
                     left join gazetteer b on o.place=b.id
    )
    select ts::date, reason,
      case when reason != 'measured' then -1
           when km < 100 then 0
           else least(15, floor(km*36 / epoch(ts-prior_ts)))::int end as band,
      (case when country is not null and first_country=ts then 1 else 0 end +
       case when device is not null and first_device=ts then 2 else 0 end),
      origin, place, ato
    from travel""",
        [shard],
    )


def aggregate(db, cutoff):
    db.execute("create temp view eligible as select * from obs where reason not in ('first','tie')")
    db.execute(
        f"create temp view evaluation as select * from eligible where day >= date '{cutoff}'"
    )
    # Keep the training data separate. No label, route frequency or future event enters a feature.
    train = db.execute(
        """select speed, novelty, count(*), sum(ato)
      from eligible where day < ? group by 1,2 order by 1,2""",
        [cutoff],
    ).fetchall()
    counts = db.sql("""select day, reason, speed, novelty, count(*), sum(ato)
      from evaluation group by 1,2,3,4 order by 1,2,3,4""").fetchall()
    exclusions = db.execute(
        """select day, reason, count(*), sum(ato) from obs
      where reason in ('first','tie') and day>=? group by 1,2 order by 1,2""",
        [cutoff],
    ).fetchall()
    db.execute("""create temp table corridors as
      select row_number() over (order by count(*) desc, origin,destination) as rid,
        origin, destination from evaluation
      where speed>=3
      group by origin,destination having count(*)>=25
      order by rid limit 300""")
    routes = db.sql("""select rid, a.city, a.country, round(a.lat,2),round(a.lon,2),
      b.city,b.country,round(b.lat,2),round(b.lon,2)
      from corridors join gazetteer a on origin=a.id join gazetteer b on destination=b.id
      order by rid""").fetchall()
    flows = db.sql("""select day,rid,speed,novelty,count(*) from evaluation
      join corridors using(origin,destination) where speed>=3
      group by 1,2,3,4 order by 1,2,3,4""").fetchall()
    return {
        "train": train,
        "counts": counts,
        "excluded": exclusions,
        "routes": routes,
        "flows": flows,
    }


def summarize(db, cutoff):
    return {
        "ranges": db.execute(
            """select if(day<?,'history','evaluation') as period,
        min(day),max(day),count(*),sum(ato), count(*) filter(where reason not in ('first','tie')),
        sum(ato) filter(where reason not in ('first','tie'))
        from obs group by 1 order by 2""",
            [cutoff],
        ).fetchall(),
        "coverage": db.execute(
            """select reason,count(*),sum(ato)
        from obs where day>=? group by 1 order by 1""",
            [cutoff],
        ).fetchall(),
        "locations": db.sql("select geo,count(*) from events group by 1 order by 1").fetchall(),
        "accounts": db.sql("select count(distinct uid) from events").fetchone()[0],
    }


def generate(db, shards=32):
    start, end = db.sql("select min(ts)::date,max(ts)::date from logins").fetchone()
    cutoff = start + timedelta(days=((end - start).days + 1) * 7 // 10)
    prepare(db, shards)
    for shard in range(shards):
        history(db, shard)
        if shard % 4 == 3:
            print(f"Built {shard + 1}/{shards} history partitions", flush=True)
    return aggregate(db, cutoff), summarize(db, cutoff)


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def main():
    source = json.loads(Path("data/ingestion.json").read_text())
    if digest(SOURCE) != source["parquet_sha256"]:
        raise ValueError("Ingestion cache does not match its manifest")
    with TemporaryDirectory(dir="data") as tmp, duckdb.connect() as db:
        db.execute("set threads=3; set memory_limit='1650MB'; set preserve_insertion_order=false")
        db.execute("set temp_directory=?", [tmp])
        db.execute("create view logins as select * from 'data/logins.parquet'")
        gazetteer(db, GeonamesCache(min_city_population=15000).get_cities().values())
        bundle, report = generate(db)
    if (
        sum(r[3] for r in report["ranges"]) != source["successful"]
        or sum(r[4] for r in report["ranges"]) != source["successful_ato"]
    ):
        raise ValueError("Successful-event ledger failed to reconcile")
    OUT.mkdir(exist_ok=True)
    artifact = OUT / "replay.json.gz"
    payload = json.dumps(bundle, ensure_ascii=False, separators=(",", ":"), default=str).encode()
    with (
        artifact.open("wb") as raw,
        gzip.GzipFile(fileobj=raw, mode="wb", filename="", mtime=0) as f,
    ):
        f.write(payload)
    report["ingestion"] = {
        k: source[k]
        for k in (
            "attempted",
            "successful",
            "failed",
            "successful_ato",
            "failed_ato",
            "rejected",
            "archive_md5",
        )
    }
    report["sha256"] = digest(artifact)
    report["content_sha256"] = hashlib.sha256(payload).hexdigest()
    print(json.dumps(report, default=str, indent=2))
    (OUT / "profile.json").write_bytes((json.dumps(report, default=str, indent=2) + "\n").encode())


if __name__ == "__main__":
    main()
