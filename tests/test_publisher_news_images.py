import io
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
from PIL import Image
from publisher_news_images import cover_urls, save_publisher_cover


class PublisherCoverTests(unittest.TestCase):
    def test_metadata_priority_and_relative_url(self):
        html = '<meta name="twitter:image" content="/twitter.jpg"><meta property="og:image" content="/cover.jpg">'
        self.assertEqual(list(cover_urls("https://example.org/story", html)),
                         ["https://example.org/cover.jpg", "https://example.org/twitter.jpg"])

    def test_resizes_and_attributes(self):
        buffer = io.BytesIO()
        Image.new("RGB", (1200, 800), "red").save(buffer, "JPEG")
        page = "https://example.org/story"
        responses = [(b'<meta property="og:image" content="/cover.jpg">', page),
                     (buffer.getvalue(), "https://example.org/cover.jpg")]
        with tempfile.TemporaryDirectory() as directory, patch("publisher_news_images.fetch_bytes", side_effect=responses):
            result = save_publisher_cover({"link_kind": "article", "url": page, "source": "Example"}, pathlib.Path(directory))
            self.assertEqual(result["author"], "Example")
            with Image.open(pathlib.Path(directory) / pathlib.Path(result["url"]).name) as image:
                self.assertEqual(image.size, (800, 450))

    def test_missing_cover_and_unverified_link(self):
        with patch("publisher_news_images.fetch_bytes", return_value=(b"<html></html>", "https://example.org/story")) as fetch:
            self.assertIsNone(save_publisher_cover({"link_kind": "publisher_site"}, pathlib.Path(".")))
            fetch.assert_not_called()
            self.assertIsNone(save_publisher_cover({"link_kind": "article", "url": "https://example.org/story"}, pathlib.Path(".")))


if __name__ == "__main__":
    unittest.main()
