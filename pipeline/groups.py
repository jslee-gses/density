"""도시 순위 비교 그룹. eFUA 번호로 적는다.

oecd  OECD 회원국 38개국의 수도 가운데 eFUA가 있는 37곳. 캔버라는 eFUA가 Woden, Belconnen 등으로 나뉘어 뺀다.
gci   Oxford Economics Global Cities Index 2025의 도시와 연결된 eFUA. big은 2015년 인구 300만 명 이상(『밀도』 3장 표본).
peer  2025년 인구 1,000만 명 이상(UN의 메가시티 인구 기준)이고 GPCI 2026의 48개 도시에 든 곳
ref   peer의 인구 기준에 못 미치지만 참고로 보여주는 도시
순위와 점수는 넣지 않고 포함 여부만 쓴다.

python pipeline/groups.py --master 3장_밀도마스터_최종_v6.xlsx --data web/public/data
"""
from __future__ import annotations
import argparse
import json
import unicodedata
from pathlib import Path
import pandas as pd

MEGACITY = 10_000_000
OECD = """Canberra|Australia;Vienna|Austria;Brussels|Belgium;Ottawa|Canada;Santiago|Chile;Bogota|Colombia;San José|Costa Rica;
Prague|Czech Republic;Copenhagen|Denmark;Tallinn|Estonia;Helsinki|Finland;Paris|France;Berlin|Germany;Athens|Greece;Budapest|Hungary;
Reykjavik|Iceland;Dublin|Ireland;Jerusalem|Israel;Rome|Italy;Tokyo|Japan;Riga|Latvia;Vilnius|Lithuania;Luxembourg|Luxembourg;
Mexico City|Mexico;Amsterdam|Netherlands;Wellington|New Zealand;Oslo|Norway;Warsaw|Poland;Lisbon|Portugal;Bratislava|Slovakia;
Ljubljana|Slovenia;Seoul|South Korea;Madrid|Spain;Stockholm|Sweden;Bern|Switzerland;Ankara|Turkey;London|United Kingdom;Washington|United States"""
# 샌프란시스코는 eFUA에서 San Jose에 합쳐져 있다.
GPCI = """London|United Kingdom;Tokyo|Japan;New York|United States;Paris|France;Seoul|South Korea;Singapore|Singapore;Amsterdam|Netherlands;
Shanghai|China;Berlin|Germany;Dubai|United Arab Emirates;Madrid|Spain;Copenhagen|Denmark;Vienna|Austria;Sydney|Australia;Stockholm|Sweden;
Beijing|China;Osaka|Japan;Melbourne|Australia;Taipei|Taiwan;San Jose|United States;Zurich|Switzerland;Hong Kong|Hong Kong;Barcelona|Spain;
Toronto|Canada;Frankfurt|Germany;Brussels|Belgium;Milan|Italy;Dublin|Ireland;Istanbul|Turkey;Boston|United States;Los Angeles|United States;
Chicago|United States;Geneva|Switzerland;Helsinki|Finland;Vancouver|Canada;Moscow|Russia;São Paulo|Brazil;Kuala Lumpur|Malaysia;
Washington|United States;Bangkok|Thailand;Fukuoka|Japan;Tel Aviv|Israel;Buenos Aires|Argentina;Mexico City|Mexico;Jakarta|Indonesia;
Cairo|Egypt;Mumbai|India;Johannesburg|South Africa"""
REF = ("Singapore", "Hong Kong")
NO_EFUA = {"Canberra"}


def fold(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c)).lower()


def find(cities, text):
    """'이름|국가' 목록 → {eFUA 번호: 이름}. 같은 나라에 이름이 겹치면 인구가 많은 쪽."""
    out = {}
    for item in text.replace("\n", "").split(";"):
        name, country = item.split("|")
        q = cities[(cities.country == country) & cities.key.str.contains(rf"(?:^|[\[ ,/-]){fold(name)}(?:$|[\] ,/-])")]
        if q.empty:
            if name not in NO_EFUA:
                raise SystemExit(f"eFUA를 찾지 못했습니다: {item}")
            continue
        out[int(q.sort_values("pop_ghs").id.iloc[-1])] = name
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--master", required=True)
    ap.add_argument("--data", required=True, type=Path)
    a = ap.parse_args()
    doc = json.loads((a.data / "cities.json").read_text(encoding="utf-8"))["efua"]
    cities = pd.DataFrame(doc["rows"], columns=doc["fields"])
    cities["key"] = cities.name.map(fold)
    pop = cities.set_index("id").pop_ghs

    m = pd.read_excel(a.master, sheet_name="1_마스터_GCI960")
    m = m[m["기술통계_대표행_표시"] == True]  # noqa: E712  eFUA 하나에 한 행
    gci = m.fua_eFUA_ID.astype(int)
    oecd, gpci = find(cities, OECD), find(cities, GPCI)
    assert len(gpci) == 48 and len(oecd) == 37 and gci.is_unique and gci.isin(pop.index).all()
    out = {
        "oecd": sorted(oecd), "gci": sorted(gci.tolist()), "big": sorted(gci[m["FUA_인구"] >= 3e6].tolist()),
        "peer": sorted(i for i in gpci if pop[i] >= MEGACITY), "ref": sorted(i for i, n in gpci.items() if n in REF),
        "names": {str(k): v for k, v in sorted({**dict(zip(gci.tolist(), m["표기명"])), **gpci, **oecd}.items())},
    }
    (a.data / "groups.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    c = cities.set_index("id")
    den = c.pop_ghs / c.area
    seoul = next(i for i, n in oecd.items() if n == "Seoul")
    for k in ("oecd", "gci", "big", "peer"):
        print(k, len(out[k]), "서울 총밀도", int((den[out[k]] > den[seoul]).sum()) + 1, "체감밀도", int((c.pwd_ghs[out[k]] > c.pwd_ghs[seoul]).sum()) + 1)
    print([out["names"][str(i)] for i in out["peer"]], [out["names"][str(i)] for i in out["ref"]])


if __name__ == "__main__":
    main()
