import datetime as dt
import json
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"scripts"))
from collect_market_ticker import main, parse_daily

class MarketTickerTests(unittest.TestCase):
    def test_valid(self):
        with patch("collect_market_ticker.dt") as clock:
            clock.date.fromisoformat=dt.date.fromisoformat
            clock.datetime.now.return_value=dt.datetime(2026,11,21,tzinfo=dt.timezone.utc)
            clock.timezone.utc=dt.timezone.utc
            q=parse_daily({"meta":{"currency":"USD"},"values":[{"datetime":"2026-11-20","close":"100"},{"datetime":"2026-11-19","close":"90"}]},"dow","DJI")
        self.assertEqual(q["symbol"], "DJI")
        self.assertEqual(q["as_of"], "2026-11-20")
        self.assertEqual(q["price"],100)
        self.assertEqual(q["previous_close"],90)
        self.assertEqual(q["market_status"],"STATUS NÃO CONFIRMADO")
    def test_output_includes_latest_trading_session_for_portal(self):
        quotes = [
            {"id": "dow", "symbol": "DJI", "price": 100, "as_of": "2026-11-19"},
            {"id": "sp500", "symbol": "SPX", "price": 200, "as_of": "2026-11-20"},
        ]
        with tempfile.TemporaryDirectory() as directory:
            output = pathlib.Path(directory) / "ticker.json"
            with patch("collect_market_ticker.OUTPUT", output), \
                 patch("collect_market_ticker.collect", return_value=quotes), \
                 patch.dict("collect_market_ticker.os.environ", {
                     "MARKET_DATA_PUBLICATION_AUTHORIZED": "yes",
                     "TWELVE_DATA_API_KEY": "unused-in-test",
                     "MARKET_SYMBOLS_JSON": '{"dow":"DJI","sp500":"SPX"}',
                 }):
                self.assertEqual(main(), 0)
            result = json.loads(output.read_text(encoding="utf-8"))
        self.assertEqual(result["updated_at"], "2026-11-20")
        self.assertEqual(result["quotes"], quotes)

    def test_missing_previous(self):
        with self.assertRaises(ValueError):
            parse_daily({"meta":{"currency":"USD"},"values":[{"datetime":"2026-11-20","close":"100"}]},"dow","DJI")
    def test_provider_error(self):
        with self.assertRaises(ValueError):
            parse_daily({"status":"error","message":"not entitled"},"dow","DJI")
    def test_invalid_price(self):
        with self.assertRaises(ValueError):
            parse_daily({"meta":{"currency":"USD"},"values":[{"datetime":"2026-11-20","close":"0"},{"datetime":"2026-11-19","close":"90"}]},"dow","DJI")
if __name__=="__main__":unittest.main()
