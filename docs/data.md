# 자료의 출처와 특성

GHS-POP과 GHS-WUP-POP은 인구 **격자**, eFUA는 도시권 **경계**다. 셋 모두 European Commission JRC의 GHSL 자료다.

| | GHS-POP | GHS-WUP-POP | eFUA |
|---|---|---|---|
| 배포명 | GHS_POP_GLOBE_R2023A | GHS_WUP_POP_GLOBE_R2025A | GHS_FUA_UCDB2015_GLOBE_R2019A |
| 형식 | 래스터 (GeoTIFF) | 래스터 (GeoTIFF) | 벡터 (GeoPackage) |
| 값 | 셀당 인구 | 셀당 인구 | 도시권 경계, 2015년 인구·면적 |
| 해상도 | 100m, 1km | 1km | 1km 셀을 묶은 경계 |
| 시점 | 1975~2030, 5년 간격 | 1975~2100, 5년 간격 | 2015 |
| 인구 원자료 | GPWv4.11 센서스 | GPWv4.11 센서스 (일부 국가 수정) | GHS-POP R2019A |
| 셀 배분 | 주거용 건물 부피(GHS-BUILT-V) | ~2020 건물 부피, 2025~ CRISP 모형 | 해당 없음 |
| 총합 기준 | WPP 2022 | WPP 2024 | 해당 없음 |
| 2025년 세계 총합 | 8,191,988,536 | 8,231,742,006 | 해당 없음 |

## 알맞은 쓰임

- **GHS-POP**: 도시 내부 구조와 체감밀도. 100m가 필요하면 이 자료뿐이다.
- **GHS-WUP-POP**: WUP 2025 도시 통계와 맞춘 비교, 2030년 이후 전망.
- **eFUA**: 통근권을 포함한 도시권 비교. 통근 통계가 없는 나라도 포함한다.

## eFUA와 격자

- JRC는 eFUA를 경계 파일 하나로만 배포한다(2026-12-22 서버 목록 확인). 별도 래스터는 없다.
- 경계선이 1km Mollweide 셀을 따라가므로 격자로 바꿔도 손실이 없다. 9,031개의 셀 수가 모두 원본 `FUA_area`와 같다.
- 웹의 ‘eFUA’ 탭은 이 격자(`efua_mask.pmtiles`)로 GHS-POP 2025년 격자를 잘라낸 것이다. 가장자리 기둥은 eFUA 안의 인구만 셀 전체 면적으로 나눈다.

## 세 도시 경계

| | eFUA | WUP 도시 | GHSL 도시중심부 |
|---|---|---|---|
| 배포명 | GHS_FUA_UCDB2015_GLOBE_R2019A | GHS_WUP_MTUC_GLOBE_R2025A V1.1 | GHS_UCDB_GLOBE_R2024A V1.2 |
| 층위 | 중심도시 + 통근권 | 도시중심부 | 도시중심부 |
| 기준 | 통근권 소속 확률 | 1,500명/km² 이상 연속 셀, 5만 명 이상 | 왼쪽과 같음 + 타당성 검증 |
| 바탕 격자 | GHS-POP R2019A | GHS-WUP-POP R2025A | GHS-POP R2023A |
| 기준 연도 | 2015 | 2025 (1975~2100 중) | 2025 |
| 개수 | 9,031 | 12,140 | 11,422 |

- **집계**: 세 경계 모두 셀 중심이 안에 있는 1km 셀로 인구, 면적, 체감밀도를 계산한다. 도시중심부의 면적은 원본과 모두 같고 인구 오차는 0.001% 이내다.
- **연결**: 함께 포함하는 GHS-POP 인구가 가장 많은 상대를 같은 도시로 본다. 한 eFUA에 도시중심부가 여러 개면 가장 큰 곳 하나와 연결된다.
- **WUP 도시 이름**: 경계 배포물에 이름이 없어 연결된 도시중심부, 없으면 eFUA의 이름을 쓴다. 570개는 이름이 없다. 공식 이름은 같은 자료의 통계 파일에 있다.

## 한계

- GHS-WUP-POP은 GHS-POP에서 파생되어 독립된 검증 자료가 아니다.
- GHS-WUP-POP이 배분을 수정한 국가: 콩고민주공화국, 에리트레아, 에티오피아, 미얀마, 네팔, 파라과이, 짐바브웨.
- 해결되지 않은 문제(JRC 기술문서): 취리히 호수 주변, 페루, 튀르키예, 서사하라의 위치 어긋남. 이집트, 이란, 일본의 일부 입력 단위와 러시아, 잠비아의 일부 시계열 불확실.
- eFUA는 추정 경계이며 OECD 공식 FUA와 다르다.

## 인용

- Schiavina M., Freire S., Carioli A., MacManus K. (2023) GHS-POP R2023A. JRC. doi:10.2905/2FF68A52-5B5B-4A22-8F40-C41DA8332CFE
- Schiavina M. et al. (2025) GHS-WUP-POP R2025A. JRC. doi:10.2905/adba95af-db56-4569-acd3-9513201eba30
- Schiavina M., Moreno-Monroy A., Maffenini L., Veneri P. (2019) GHS-FUA R2019A. JRC. doi:10.2905/347F0337-F2DA-4592-87B3-E25975EC2C95
- Moreno-Monroy A., Schiavina M., Veneri P. (2021) Metropolitan areas in the world. Journal of Urban Economics 125, 103242.
