# density — 밀도 지구본

전 세계 1km 인구 격자와 도시권 경계를 지구본 위에서 비교하는 웹 지도입니다.

공개 주소: https://density-globe-production.up.railway.app

- 인구 격자: GHS-POP R2023A, GHS-WUP-POP R2025A (모두 2025년), eFUA 안의 GHS-POP
- 경계: eFUA (GHS-FUA R2019A, 2015년) 9,031개, WUP 도시 (GHS-WUP-MTUC R2025A, 2025년) 12,140개, GHSL 도시중심부 (GHS-UCDB R2024A V1.2, 2025년) 11,422개
- 국가 집중도: 1위 도시 인구 비중, 1·2위 도시 배율, HHI를 세 경계로 비교하고, 경계와 무관한 '인구 절반이 사는 땅'을 함께 표시
- 국가 집중도 순위: 전체, OECD, 한국과 견줄 나라
- 도시 순위: OECD 수도, GCI 포함 도시, 서울과 견줄 도시 안에서 총밀도·체감밀도·인구 순위
- 연도 축: WUP 도시 1975~2050년(연도별 경계), 도시중심부 1975~2030년(2025년 경계 고정). 국가 집중도, 도시별 총밀도·인구·면적 그래프, 도시 범위의 확장 지도
- 도시 정보: 같은 도시의 세 경계 비교, 같은 경계의 두 격자 비교 (인구, 면적, 총밀도, 체감밀도)

## 실행

```bash
cd web
npm ci
npm run dev
```

변환된 데이터가 `web/public/data`에 들어 있어 원본 없이 실행됩니다.

## 데이터 다시 만들기

원본은 JRC에서 받으며 저장소에 넣지 않습니다. 메모리 7GB, 약 2분이 필요합니다.

```bash
pip install -r requirements.txt
(cd web && npm ci && npm run basemap)   # 국경 도형
python pipeline/build.py \
  --pop GHS_POP_E2025_GLOBE_R2023A_54009_1000_V1_0.tif \
  --wup GHS_WUP_POP_E2025_GLOBE_R2025A_54009_1000_V1_0.tif \
  --fua GHS_FUA_UCDB2015_GLOBE_R2019A_54009_1K_V1_0.gpkg \
  --wupcity GHS_WUP_MTUC_MT_GLOBE_R2025A_v1_1.shp \
  --wupdb WUP2025-DB-DEGURBA-Cities-Population-Surface-Data.csv.gz \
  --uc GHS_UCDB_GLOBE_R2024A.gpkg \
  --out web/public/data
git clone --depth 1 https://github.com/PPgp/wpp2022
python pipeline/history.py --uc GHS_UCDB_GLOBE_R2024A.gpkg --wpp wpp2022/data --data web/public/data
git clone --depth 1 https://github.com/PPgp/wpp2024
python pipeline/wup_history.py --wupdb WUP2025-DB-DEGURBA-Cities-Population-Surface-Data.csv.gz \
  --wupcity GHS_WUP_MTUC_MT_GLOBE_R2025A_v1_1.shp --wpp wpp2024/data --data web/public/data
python pipeline/groups.py --master 3장_밀도마스터_최종_v6.xlsx --data web/public/data   # 비교 그룹
```

## 검사

```bash
python -m pytest tests
cd web && npm test
```

## 배포

`Dockerfile`이 웹을 빌드해 Caddy로 제공합니다. Railway 프로젝트 `density-globe`가 `main` 브랜치를 따라가며, 푸시하면 자동으로 다시 배포합니다. DB와 환경변수는 필요 없습니다.

설계와 다음 단계는 [docs/design.md](docs/design.md)에 있습니다.

자료별 특성과 한계는 [docs/data.md](docs/data.md)에 있습니다.

## 출처

- Schiavina M. et al. (2023) GHS-POP R2023A. European Commission, JRC.
- Schiavina M. et al. (2025) GHS-WUP-POP R2025A. European Commission, JRC.
- Schiavina M. et al. (2019) GHS-FUA R2019A. European Commission, JRC. doi:10.2905/347F0337-F2DA-4592-87B3-E25975EC2C95
- Schiavina M. et al. (2025) GHS-WUP-MTUC R2025A. European Commission, JRC.
- Mari Rivero I. et al. (2024) GHS-UCDB R2024A. European Commission, JRC. doi:10.2905/1a338be6-7eaf-480c-9664-3a8ade88cbcd
- United Nations, DESA, Population Division (2022) World Population Prospects 2022. CC BY 3.0 IGO.
- United Nations, DESA, Population Division (2024) World Population Prospects 2024. CC BY 3.0 IGO.
- United Nations, DESA, Population Division (2025) World Urbanization Prospects 2025. CC BY 3.0 IGO.
- Natural Earth (국경, 해안선)
