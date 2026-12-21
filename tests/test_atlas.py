import unittest

from fastapi.testclient import TestClient

from api import app
from immolens_market.atlas import band, region_id, scale


class AtlasTests(unittest.TestCase):
    def test_scientific_ids(self):
        self.assertEqual(region_id("1,1e+08"), "110000000")
        self.assertEqual(region_id("2e+07"), "20000000")
        with self.assertRaises(ValueError):
            region_id("1.2")

    def test_open_classes(self):
        self.assertEqual(scale(band("bis unter 1400"), 80), [None, 112000])
        self.assertEqual(scale(band("3250 und mehr"), 80), [260000, None])
        with self.assertRaises(ValueError):
            band("400 bis unter 200")

    def test_map(self):
        regions = TestClient(app).get("/v3/germany").json()["regions"]
        self.assertEqual(len(regions), 505)
        self.assertEqual(len({r["state"] for r in regions.values()}), 16)
        for region in regions.values():
            self.assertTrue(region["path"].startswith("M"))
            self.assertEqual(set(region["years"]), {"2023", "2024"})
            for classes in region["years"].values():
                self.assertEqual(set(classes), {"existing", "detached", "new"})

    def test_city_and_county(self):
        client = TestClient(app)
        url = "/v3/germany/{}?kind=existing&area_m2=80"
        for key, expected in [("73120000", [220000, 260000]), ("73350000", [140000, 180000])]:
            result = client.get(url.format(key)).json()
            self.assertEqual(result["years"]["2024"]["eur"], expected)
        self.assertEqual(client.get(url.format("unknown")).status_code, 404)
        self.assertEqual(client.get(url.format("73120000") + "0").status_code, 422)
