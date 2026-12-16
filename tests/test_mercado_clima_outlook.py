import datetime as dt
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("outlook", Path(__file__).resolve().parents[1]/"scripts"/"mercado_clima_outlook.py")
outlook = importlib.util.module_from_spec(spec)
spec.loader.exec_module(outlook)

class ClimateOutlookTests(unittest.TestCase):
    def test_cumulative_rain_and_mean_soil(self):
        start = dt.date(2026,1,1)
        days = {(start+dt.timedelta(days=i)).isoformat():(2,25,.7) for i in range(1,121)}
        result = outlook.summarize(days,start,"climatology")
        self.assertEqual([r["days"] for r in result],[30,60,90,120])
        self.assertEqual(result[-1]["rain_mm"],240)
        self.assertEqual(result[-1]["soil"],.7)

    def test_missing_day_is_not_fabricated(self):
        result = outlook.summarize({},dt.date(2026,1,1),"climatology")
        self.assertTrue(all(r["status"]=="unavailable" for r in result))

    def test_month_boundary(self):
        region = {"baseline":{"JAN":{"rain":2,"temp":25},"FEB":{"rain":4,"temp":26}}}
        days = outlook.normals_days(region,{"JAN":.6,"FEB":.8},dt.date(2026,1,30))
        self.assertEqual(days["2026-01-31"],(2,25,.6))
        self.assertEqual(days["2026-02-01"],(4,26,.8))
