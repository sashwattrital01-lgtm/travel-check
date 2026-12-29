import duckdb

from build import gazetteer, history, prepare


def observations(shards, future=False):
    with duckdb.connect() as db:
        gazetteer(
            db,
            [
                {
                    "geonameid": i + 1,
                    "countrycode": cc,
                    "name": city,
                    "latitude": 0,
                    "longitude": i * 9,
                }
                for i, (cc, city) in enumerate([("AA", "A"), ("BB", "B"), ("CC", "C"), ("CC", "C")])
            ],
        )
        db.execute("""create table logins (event_id int,uid bigint,ts timestamp,country varchar,city varchar,device varchar,ato boolean);
        insert into logins values
        (2,1,'2020-02-01 01:00','BB','B','mobile',true),
        (1,1,'2020-02-01 00:00','AA','A','mobile',false),
        (3,1,'2020-02-01 02:00','AA','A','desktop',false),
        (4,1,'2020-02-01 03:00','AA',null,null,false),
        (5,1,'2020-02-01 04:00','BB','B','desktop',false),
        (6,1,'2020-02-01 05:00','CC','C','mobile',false),
        (7,1,'2020-02-01 06:00','CC','Other','mobile',false),
        (8,2,'2020-02-02 00:00','AA','A','desktop',false),
        (9,2,'2020-02-02 00:00','BB','B','mobile',false),
        (10,2,'2020-02-02 01:00','AA','A','mobile',true),
        (11,2,'2020-02-02 02:00','AA','A','mobile',false);
        """)
        if future:
            db.execute("""update logins set ato = not ato;
            insert into logins values (12,1,'2021-01-01 00:00','BB','B','desktop',true)""")
        prepare(db, shards)
        for shard in range(shards):
            history(db, shard)
        return db.sql("""select reason, speed, novelty from obs where day<'2021-01-01'
            order by 1,2,3""").fetchall()


def test_prior_only_sharding_and_geo():
    rows = observations(1)
    assert rows == observations(3, True)
    assert len(rows) == 11
    assert rows.count(("tie", -1, 0)) == 1
    assert sum(r[0] == "tie" for r in rows) == 3
    assert ("measured", 10, 1) in rows
    assert ("measured", 10, 2) in rows
    assert ("measured", 0, 0) in rows
    assert ("ambiguous", -1, 1) in rows
    assert ("unmatched", -1, 0) in rows
    assert rows.count(("missing", -1, 0)) == 2
