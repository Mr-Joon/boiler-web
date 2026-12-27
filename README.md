# 보일러 웹 화면

집 보일러를 조회하고 조작하는 화면입니다. 화면 파일만 들어 있으며, 계정이나 예약 내용은 없습니다.

- `index.html`, `style.css`: 화면의 모양 (모바일, 패드, PC 배치는 `style.css` 아래쪽)
- `app.js`: 로그인과 첫 화면 / `schedule.js`: 예약 / `records.js`: 기록과 데이터 / `core.js`: 함께 쓰는 기능
- `monitor.js`: 가로 화면에서 보기만 하는 모니터 (주소 끝에 `#monitor`) / `awake.js`: 화면 안 꺼짐과 밤에 어둡게
- `logic.js`: 예약 계산 / `update.js`: 새 버전 안내
- `icons.woff2`: [Material Design Icons](https://pictogrammers.com/library/mdi/) (Apache License 2.0) 중 쓰는 것만 담은 글꼴
- 날씨: [MET Norway](https://api.met.no/) (CC BY 4.0)

버전을 올릴 때는 `core.js`의 `VERSION`과, 각 파일의 `?v=` 숫자, `version.json`의 `version`을 함께 바꿉니다. (예전 파일이 섞여 보이지 않게 합니다)

`version.json`의 `least`는 서버와 맞지 않아 꼭 업데이트해야 할 때만 올립니다. 이보다 옛 화면에는 "나중에" 버튼이 나오지 않습니다.
