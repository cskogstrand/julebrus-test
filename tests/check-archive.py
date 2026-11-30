"""Compare every imported historical entry, evaluation and comment with the supplied XLSX."""

import json
from datetime import date, timedelta
from math import isclose
from pathlib import Path
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
archive = json.loads((ROOT / "server/fixtures/2025.json").read_text())
ns = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def data_rows(workbook, sheet, strings):
    root = ET.fromstring(workbook.read(f"xl/worksheets/sheet{sheet}.xml"))
    for row in root.findall(".//x:sheetData/x:row", ns)[1:]:
        values = {}
        for cell in row.findall("x:c", ns):
            value = cell.findtext("x:v", namespaces=ns)
            if not value:
                continue
            column = re.sub(r"\d+$", "", cell.attrib["r"])
            values[column] = strings[int(value)] if cell.get("t") == "s" else value
        if "A" in values:
            values["A"] = (date(1899, 12, 30) + timedelta(days=int(float(values["A"])))).isoformat()
            yield values


with ZipFile(ROOT / "templates/Julebrus test 2025.xlsx") as book:
    string_table = ET.fromstring(book.read("xl/sharedStrings.xml"))
    strings = ["".join(item.itertext()) for item in string_table]
    days = list(data_rows(book, 1, strings))
    evaluations = list(data_rows(book, 2, strings))

assert [row["A"] for row in days] == [entry["date"] for entry in archive["entries"]]
assert (days[0]["A"], days[-1]["A"]) == (archive["startDate"], archive["endDate"])
assert list(dict.fromkeys(row["H"] for row in evaluations)) == archive["participants"]
for entry, day in zip(archive["entries"], days):
    assert [entry[key] for key in ("name", "color", "sugar", "container")] == [
        day[key] for key in ("B", "D", "E", "F")
    ]
    assert entry["bonus"] is False
    scores = entry["scores"]
    rows = [row for row in evaluations if row["A"] == entry["date"]]
    assert len(rows) == len(scores) == len(archive["participants"])
    for score, row in zip(scores, rows):
        assert score == {
            "participant": row["H"], "taste": float(row["I"]), "texture": float(row["J"]),
            "christmas": float(row["K"]), "positive": row.get("M", ""), "negative": row.get("L", "")
        }
    average = sum(s["taste"] + s["texture"] + s["christmas"] for s in scores) / (3 * len(scores))
    assert isclose(average, float(day["G"]), abs_tol=1e-8)

assert len(evaluations) == sum(len(entry["scores"]) for entry in archive["entries"])
print(f"Verified {len(days)} calendar entries and {len(evaluations)} evaluations against the workbook.")
