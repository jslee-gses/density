# density — 밀도 지구본

전 세계 1km 인구 격자와 도시권 경계를 지구본 위에서 비교하는 웹 지도입니다.

공개 주소: https://density-globe-production.up.railway.app

- 인구 격자: GHS-POP R2023A, GHS-WUP-POP R2025A (모두 2025년), 두 격자의 차이
- 경계: eFUA (GHS-FUA R2019A, 2015년) 9,031개, eFUA 안의 격자만 보기
- 도시 정보: 인구, 총밀도, 체감밀도(1km 인구가중), eFUA와 도시중심부 비교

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
python pipeline/build.py \
  --pop GHS_POP_E2025_GLOBE_R2023A_54009_1000_V1_0.tif \
  --wup GHS_WUP_POP_E2025_GLOBE_R2025A_54009_1000_V1_0.tif \
  --fua GHS_FUA_UCDB2015_GLOBE_R2019A_54009_1K_V1_0.gpkg \
  --out web/public/data
```

## 검사

```bash
python -m pytest tests
cd web && npm test
```

## 배포

`Dockerfile`이 웹을 빌드해 Caddy로 제공합니다. Railway 프로젝트 `density-globe`가 `feat/globe-stage1` 브랜치를 따라가며, 푸시하면 자동으로 다시 배포합니다. DB와 환경변수는 필요 없습니다.

설계와 다음 단계는 [docs/design.md](docs/design.md)에 있습니다.

자료별 특성과 한계는 [docs/data.md](docs/data.md)에 있습니다.

## 출처

- Schiavina M. et al. (2023) GHS-POP R2023A. European Commission, JRC.
- Schiavina M. et al. (2025) GHS-WUP-POP R2025A. European Commission, JRC.
- Schiavina M. et al. (2019) GHS-FUA R2019A. European Commission, JRC. doi:10.2905/347F0337-F2DA-4592-87B3-E25975EC2C95
- Natural Earth (국경, 해안선)
