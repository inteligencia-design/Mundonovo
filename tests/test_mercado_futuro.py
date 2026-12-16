import datetime as dt
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch
import json
from urllib.parse import parse_qs, urlparse

spec=importlib.util.spec_from_file_location("forecast",Path(__file__).resolve().parents[1]/"scripts"/"mercado_futuro.py")
f=importlib.util.module_from_spec(spec)
spec.loader.exec_module(f)

class ForecastTests(unittest.TestCase):
    def test_stale_is_not_forecast(self):
        start=dt.date(2025,1,1)
        points=[(start+dt.timedelta(days=i),100.0) for i in range(100)]
        result=f.evaluate(points,"daily",dt.date(2026,1,1))
        self.assertEqual(result["status"],"stale")
        self.assertEqual(result["horizons"],[])

    def test_cutoff_and_invalid_values(self):
        rows=[{"date":"2026-01-01","value":2},{"date":"2027-01-01","value":3},
              {"date":"2026-01-02","value":float("nan")},{"date":"2026-01-03","value":-1}]
        self.assertEqual(f.normalize(rows,"history",dt.date(2026,1,5),"daily"),[(dt.date(2026,1,1),2)])

    def test_constant_series_stays_constant(self):
        start=dt.date(2025,1,1)
        points=[(start+dt.timedelta(days=i),100.0) for i in range(450)]
        result=f.evaluate(points,"daily",points[-1][0])
        self.assertEqual(len(result["horizons"]),5)
        for h in result["horizons"]:
            self.assertEqual(h["method"],"ensemble")
            self.assertAlmostEqual(h["central"],100)
            if h["status"] == "estimated":
                self.assertAlmostEqual(h["lower"],100)
                self.assertAlmostEqual(h["upper"],100)

    def test_unvalidated_horizons_are_labeled_reference(self):
        start=dt.date(2025,1,1)
        points=[(start+dt.timedelta(days=i),100.0) for i in range(40)]
        result=f.evaluate(points,"daily",points[-1][0])
        self.assertEqual([h["days"] for h in result["horizons"]],[30,60,90,120,180])
        for h in result["horizons"]:
            self.assertEqual(h["status"],"reference")
            self.assertEqual(h["central"],100)
            self.assertNotIn("lower",h)
            self.assertEqual(h["validation"],"limited")

    def test_damped_trend_varies_by_horizon(self):
        start=dt.date(2025,1,1)
        points=[(start+dt.timedelta(days=i),100*1.001**i) for i in range(450)]
        result=f.evaluate(points,"daily",points[-1][0])
        values=[h["central"] for h in result["horizons"]]
        self.assertTrue(all(v > points[-1][1] for v in values))
        self.assertGreater(max(values) - min(values), 0.01)
        for h in result["horizons"]:
            self.assertAlmostEqual(sum(h["weights"].values()),1)

    def test_short_series_has_no_estimate(self):
        result=f.evaluate([(dt.date(2026,1,1),10)],"daily",dt.date(2026,1,1))
        self.assertEqual(result["status"],"insufficient")
        self.assertEqual(result["horizons"],[])

    def test_weekly_uses_publication_cutoff(self):
        rows=[{"period_end":"2026-12-11","published_date":"12/14/2026 07:00:00","price":50}]
        self.assertEqual(f.normalize(rows,"history",dt.date(2026,12,12),"weekly"),[])
        self.assertEqual(f.normalize(rows,"history",dt.date(2026,12,15),"weekly"),[(dt.date(2026,12,11),50)])

    def test_bcb_request_and_closing_rate(self):
        start=dt.date(2026,9,1)
        rows=[{"dataHoraCotacao":(start+dt.timedelta(days=i)).isoformat()+" 13:00:00",
               "cotacaoVenda":5.0,"tipoBoletim":"Fechamento"} for i in range(80)]
        rows.append({"dataHoraCotacao":"2026-11-19 14:00:00","cotacaoVenda":8.0,"tipoBoletim":"Abertura"})
        def fetch(url):
            if "fred.stlouisfed.org" in url:
                raise OSError("offline")
            query=parse_qs(urlparse(url).query)
            self.assertIn("@dataFinalCotacao",query)
            self.assertEqual(query["@moeda"],["'USD'"])
            return json.dumps({"value":rows})
        with patch.object(f,"fetch_text",side_effect=fetch):
            data,errors=f.refresh_official(dt.date(2026,12,1))
        self.assertEqual(len(data["usd-brl"]["history"]),80)
        self.assertEqual(set(errors),{"brent","wti"})

if __name__=="__main__":
    unittest.main()
