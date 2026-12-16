import datetime as dt
import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("climate",Path(__file__).resolve().parents[1]/"scripts"/"mercado_clima.py")
c=importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)

class ClimateTests(unittest.TestCase):
    def test_summary_and_missing_soil(self):
        start=dt.date(2026,11,1)
        days=[{"date":(start+dt.timedelta(days=i)).isoformat(),"rain":0.5,"temp":25,
               "soil":None,"min":18,"max":33,"solar":5} for i in range(30)]
        baseline={m:{"rain":2,"temp":24} for m in c.MONTHS}
        s=c.summarize(days,baseline)
        self.assertEqual(s["rain_mm"],15)
        self.assertEqual(s["rain_anomaly_pct"],-75)
        self.assertEqual(s["temp_anomaly_c"],1)
        self.assertEqual(s["dry_streak"],30)
        self.assertIsNone(s["soil_fraction"])
    def test_reject_fill_and_short_period(self):
        self.assertFalse(c.valid(-999))
        self.assertFalse(c.valid(float("nan")))
        with self.assertRaises(ValueError):
            c.summarize([], {})

if __name__=="__main__":
    unittest.main()
