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
                self.assertEqual(set(classes), {"detached", "new"})

    def test_classes_agree_with_the_printed_report(self):
        """Statements in the text of the report (pages 58, 80 and 81), for 2024.

        The CSV column for resale apartments fails this kind of check, which is
        why it is not published (GERMANY.md).
        """
        regions = TestClient(app).get("/v3/germany").json()["regions"].values()
        classes = {r["name"]: r["years"]["2024"] for r in regions}
        for name in ("Heinsberg, Ldkr.", "Herford- Ldkr.", "Neckar-Odenwald-Kreis"):
            self.assertEqual(classes[name]["new"], [None, 3430], name)
        for name in ("Leipzig", "Erfurt", "Friesland, Ldkr.- Küste"):
            self.assertEqual(classes[name]["new"], [5683, None], name)
        for name in ("Landshut", "Kempten (Allgäu)", "Ansbach", "Würzburg", "Neu-Ulm, Ldkr."):
            self.assertEqual(classes[name]["detached"], [3500, None], name)
        # Median price of new apartments: 4,300 EUR per square metre.
        middle = sorted((c["new"] for c in classes.values()), key=lambda band: band[0] or 0)[252]
        self.assertTrue(middle[0] <= 4300 < middle[1])

    def test_resale_apartments_are_not_served(self):
        response = TestClient(app).get("/v3/germany/73120000?kind=existing&area_m2=80")
        self.assertEqual(response.status_code, 422)

    def test_city_and_county(self):
        client = TestClient(app)
        url = "/v3/germany/{}?kind=new&area_m2=80"
        for key, expected in [("73120000", [304000, 329200]), ("73350000", [None, 274400])]:
            result = client.get(url.format(key)).json()
            self.assertEqual(result["years"]["2024"]["eur"], expected)
        self.assertEqual(client.get(url.format("unknown")).status_code, 404)
        self.assertEqual(client.get(url.format("73120000") + "0").status_code, 422)
