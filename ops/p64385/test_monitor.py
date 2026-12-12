from monitor import check, dt
import unittest

now=dt.datetime(2026,12,12,13,0,tzinfo=dt.timezone.utc)
def row(age):
    time=now-dt.timedelta(seconds=age)
    return dict(status="verified",at=time.isoformat(),size_bytes=100,sha256="b"*64,
                name=f"apollo-{time:%Y%m%dT%H%M%SZ}-ABC123.archive.gz.age")

class Monitor(unittest.TestCase):
    def test_ok(self):
        self.assertIsNone(check([row(75),row(975)],now))
    def test_alarm(self):
        for events in [[],[row(1)],[row(1),row(1)],[row(901),row(1200)],
                       [row(10),row(911)], [dict(row(60),at=now.isoformat()),row(920)],[row(-1),row(3)],
                       [dict(row(10),sha256=""),row(300)],
                       [dict(row(10),status="failed"),row(300),row(600)]]:
            with self.subTest(events=events):
                self.assertTrue(check(events,now))
