# 하늘농사 공유 주문판 — Apps Script 배포 안내

주문 데이터는 구글 스프레드시트 **하늘농사_주문관리**의 `orders` 시트에 저장됩니다.

- 스프레드시트 ID: `1WDFfet11Bo5e0MKVYQLBzjcj_FO_8B4eNHBD2DydRLE`
- 주소: <https://docs.google.com/spreadsheets/d/1WDFfet11Bo5e0MKVYQLBzjcj_FO_8B4eNHBD2DydRLE/edit>
- 시트 이름: `orders` (1행 헤더: `order_id | created_at | updated_at | name | phone | address | items_json | items_summary | estimated_total | shipping_fee | request_note | pw_hash | status | admin_note`)

## 가장 빠른 배포 방법 (구글 계정 `schjym@gmail.com`으로 로그인된 상태)

1. 위 스프레드시트를 엽니다.
2. 메뉴에서 **확장 프로그램 → Apps Script**를 누릅니다.
   (시트에 연결된(컨테이너 바인딩) 스크립트가 바로 만들어집니다.)
3. 편집기에 들어 있는 기본 코드를 모두 지우고, 같은 폴더의 **`Code.gs` 내용 전체**를 붙여넣습니다.
4. 저장(💾)을 누릅니다.
5. 오른쪽 위 **배포 → 새 배포**를 누릅니다.
   - 유형 선택(⚙️) → **웹 앱**
   - 설명: `하늘농사 주문판 API`
   - 다음 사용자로 실행: **나**
   - 액세스 권한이 있는 사용자: **모든 사용자** (익명 포함)
6. **배포**를 누르고, 권한 요청 화면에서 **액세스를 허용**합니다.
   (본인이 만든 스크립트라 "고급 → 프로젝트에 이동(안전하지 않음)" 확인이 나올 수 있습니다.)
7. 완료되면 나오는 **웹 앱 URL**(`https://script.google.com/macros/s/.../exec`)을 복사합니다.
8. `haneul-nongsa` 저장소의 `index.html` 안에 있는
   ```js
   var ORDER_API_URL = "";
   ```
   의 따옴표 안에 그 URL을 붙여넣고 `main`·`gh-pages`에 커밋·푸시합니다.
   (또는 피클에게 이 URL을 보내면 반영해 드립니다.)
9. 사이트 <https://schjym.github.io/haneul-nongsa/> 를 연 뒤,
   주문판의 **관리자 모드 → 관리자 비밀번호 최초 설정**에서 관리자 비밀번호(8자리 이상)를 정합니다.
   - 관리자 비밀번호는 `ADMIN_HASH`(`salt$hash`)로 스크립트 속성에만 저장되며, 시트·저장소에는 저장되지 않습니다.

## 배포 후 확인

- 브라우저 주소창에 `<웹 앱 URL>?action=health` 를 열면 `{"ok":true, ...}` 가 보입니다.
- `<웹 앱 URL>?action=list` 은 `{"ok":true,"orders":[]}` 처럼 보이며, 주문이 있어도 이름·연락처·주소는 서버에서 마스킹되어 나옵니다.
- 사이트에서 주문을 등록하면 시트 `orders`에 한 줄이 추가되고, 주문판에 `접수` 상태로 표시됩니다.

## API 요약

| 요청 | 용도 |
|---|---|
| `GET  ?action=health` | 서버 상태 확인 (`{ok:true}`) |
| `GET  ?action=list` | 주문 목록 — 이름(`홍*동`)·연락처(`010-****-1234`)·주소(시·군·구까지만) 서버 마스킹 |
| `GET  ?action=admin_info` | 관리자 비밀번호 설정 여부와 salt 조회 |
| `POST action=create` | 새 주문 등록 — 상태 `접수`, `pw_hash`(`salt$hash`) 저장 |
| `POST action=verify_user` | `order_id` + `pw_hash` 일치 확인 |
| `POST action=update_by_user` | `order_id` + `pw_hash` 일치 시 발송 전 주문 수정/취소 |
| `POST action=admin_init` | `ADMIN_HASH` 최초 설정(이미 있으면 현재 `admin_hash` 검증 후 변경) |
| `POST action=admin_list` | 관리자 전체 정보 조회 (`admin_hash` 검증) |
| `POST action=admin_update` | 상태 변경(`접수`/`입금확인`/`준비중`/`발송`/`배송완료`/`취소`), 관리자 메모, 주문 내용 수정 |
| `POST action=admin_delete` | 주문 삭제 |

POST 본문은 `Content-Type: text/plain` 에 JSON 문자열로 보냅니다(CORS 사전 요청 회피).
