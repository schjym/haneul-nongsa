# 🌾 하늘농사 홈페이지

시골에서 직접 기른 고추·구기자를 소개하고, 전화·문자로 주문받는 홈페이지입니다.

- **사이트 주소**: <https://schjym.github.io/haneul-nongsa/>
- **관리자 화면**: <https://schjym.github.io/haneul-nongsa/admin.html>
- 저장소: `schjym/haneul-nongsa` (공개)

> ⚠️ 이 저장소는 **누구나 볼 수 있습니다.** 주민등록번호·계좌번호·집 주소 같은 개인정보는 절대 넣지 마세요.

> 📌 이 홈페이지는 저장소의 **`gh-pages` 브랜치**에 있는 파일을 그대로 게시합니다.
> `main` 브랜치는 같은 내용의 사본일 뿐입니다. 제품을 올리면 두 브랜치가 함께 맞춰지므로
> 브랜치 이름은 신경 쓰지 않으셔도 됩니다. (Settings → Pages 의 브랜치를 바꾸면 사이트가 비어 보입니다.)

---

## 1. 먼저 채워야 하는 자리 (지금 비어 있음)

지금은 사이트가 만들어지기만 했고, 아래 칸들이 비어 있습니다. 채우면 그 줄이 저절로 나타납니다. **비어 있으면 화면에서 숨겨집니다.**

### `data/site.json` — 가게 정보와 안내 글

| 칸 이름 | 무엇을 넣나 | 예 |
|---|---|---|
| `phone` | 전화번호 (제품마다 '전화 주문' 버튼이 생깁니다) | `"010-1234-5678"` |
| `smsPhone` | 문자 받을 번호. 비우면 `phone` 을 씁니다 | `"010-1234-5678"` |
| `kakaoChannel` | 카카오톡 채널 주소 | `"https://pf.kakao.com/_abcd1234"` |
| `email` | 이메일 | `"abc@naver.com"` |
| `businessName` | 상호 | `"하늘농사"` |
| `ownerName` | 대표자 이름 | `"손철호"` |
| `businessNumber` | 사업자등록번호 | `"123-45-67890"` |
| `address` | 사업장 주소 (집 주소 말고, 사업자등록증에 적힌 주소) | |
| `tagline` | 첫 화면 한 줄 소개 | |
| `farmIntro` | '농장 이야기' 문단들 (여러 줄) | |
| `orderGuide` | '주문·배송 안내' 항목들 (여러 줄) | |

### `data/products.json` — 제품

| 칸 이름 | 무엇을 넣나 |
|---|---|
| `price` | 숫자만. 예: `15000` |
| `priceText` | `"가격 문의"` 처럼 글자로 보여 주고 싶을 때 (있으면 이게 우선) |
| `image` | 사진 경로. 예: `"images/gochu.jpg"` |
| `visible` | `false` 로 바꾸면 사이트에서 숨김 |
| `soldout` | `true` 면 '품절' 표시 |

### 사진

`images/` 폴더에 넣으면 됩니다. 지금은 `gochu.jpg`, `gugija.jpg` 자리만 잡혀 있고 파일이 없어서 **회색 '사진 준비 중' 칸**이 보입니다. 사진을 넣으면 그 자리에 나옵니다.

- 가로 1200픽셀 정도, 1MB 이하를 권합니다. (휴대폰 사진 그대로도 되지만 크면 느려집니다)
- 파일 이름은 영문 소문자로. 예: `gochu-2026.jpg`

---

## 2. 제품 올리는 방법 (편한 것 하나만 쓰면 됩니다)

### ① 관리자 화면에서 올리기 (휴대폰에서도 됨) — 추천

1. <https://schjym.github.io/haneul-nongsa/admin.html> 를 엽니다.
2. 처음 한 번만 GitHub 토큰을 붙여넣습니다. (아래 3번 참고)
3. 이름·단위·가격·설명을 적고 사진을 고른 뒤 **저장하기**를 누릅니다.
4. **1~2분 뒤** 사이트에 나타납니다.

관리자 화면에서는 제품 **수정 / 품절 표시 / 숨기기 / 삭제 / 순서 바꾸기**도 됩니다. 누르면 바로 저장됩니다.

### ② `제품추가.bat` 더블클릭

PC에서만 됩니다. (아래 4번 '처음 한 번만 하는 준비' 필요)

1. 홈페이지 폴더에서 **`제품추가.bat`** 을 더블클릭합니다.
2. 물어보는 대로 이름, 단위, 가격(모르면 그냥 엔터), 설명, 사진 경로를 넣습니다.
3. 알아서 저장하고 GitHub 에 올립니다. 1~2분 뒤 사이트에 나타납니다.

### ③ 채팅으로 보내기

사진과 함께 "이거 올려줘 — 이름 ○○, 단위 ○○, 가격 ○○, 설명 ○○" 이라고 보내면 대신 올려 드립니다.

### ④ 직접 고치기 (고급)

`data/products.json` 을 메모장으로 열어 고치고 GitHub 에 올려도 됩니다. 형식은 위 표 참고.

---

## 3. 관리자 토큰 (처음 한 번만)

관리자 화면은 **이 저장소 하나만 건드릴 수 있는 토큰**을 씁니다. 비밀번호를 코드에 넣는 방식은 공개 사이트라 소스만 보면 뚫리기 때문에 쓰지 않습니다.

1. <https://github.com/settings/personal-access-tokens/new> 를 엽니다. (GitHub 로그인)
2. **Token name**: `haneul-admin`
3. **Expiration**: 원하는 기간 (예: 90 days). 만료되면 새로 만들면 됩니다.
4. **Repository access**: `Only select repositories` → **haneul-nongsa** 만 선택
5. **Permissions → Repository permissions → Contents**: `Read and write`
6. **Generate token** → 나온 `github_pat_...` 값을 복사 (창을 닫으면 다시 볼 수 없습니다)
7. 관리자 화면의 칸에 붙여넣고 저장

- 토큰은 **그 브라우저에만** 저장되고, 저장소에는 올라가지 않습니다.
- 공용 컴퓨터에서는 쓰지 마세요. 쓰셨다면 관리자 화면에서 **로그아웃**을 누르면 지워집니다.
- 토큰이 만료되면 관리자 화면에 "토큰이 올바르지 않거나 만료되었습니다" 라고 나옵니다. 로그아웃 후 새 토큰을 넣으면 됩니다.

---

## 4. 처음 한 번만 하는 준비 (`제품추가.bat` 을 쓰려면)

1. **Python 설치** — <https://www.python.org/downloads/> 에서 받아 설치할 때 **`Add python.exe to PATH`** 를 꼭 체크합니다.
2. **Git 설치** — <https://git-scm.com/download/win> (또는 GitHub Desktop)
3. **폴더 받기** — 명령 창에서:
   ```
   git clone https://github.com/schjym/haneul-nongsa.git
   ```
   GitHub Desktop 을 쓰면 GitHub 에서 `Code → Open with GitHub Desktop` 으로 받아도 됩니다.
4. 받은 폴더 안의 `제품추가.bat` 을 더블클릭합니다.

인터넷·로그인 문제로 push 가 실패하면, 커밋은 PC에 남아 있으니 GitHub Desktop 에서 **Push origin** 을 누르면 됩니다.

---

## 5. 파일 구조

```
index.html          첫 화면 (브랜드, 제품, 농장 이야기, 주문 안내, 문의)
admin.html          관리자 화면 (제품 등록·수정)
css/style.css       사이트 디자인
css/admin.css       관리자 화면 디자인
js/app.js           data/*.json 을 읽어 제품 카드와 안내 글을 그림
js/admin.js         관리자 화면 동작 (GitHub API 로 저장)
data/products.json  제품 목록 (여기만 고치면 제품이 바뀜)
data/site.json      가게 이름·연락처·사업자 정보·안내 글
images/             제품 사진
add_product.py      제품 추가 프로그램 (파이썬 표준 라이브러리만 사용)
제품추가.bat        위 프로그램을 더블클릭으로 실행
.nojekyll           GitHub Pages 가 파일을 그대로 올리도록 하는 표시
```

## 6. 사이트가 바로 안 바뀔 때

- GitHub Pages 반영에 **1~2분** 걸립니다. 조금 기다려 보세요.
- 휴대폰 브라우저는 예전 화면을 기억합니다. **새로 고침**을 한 번 해 주세요.
- 그래도 안 되면 GitHub 저장소의 **Actions** 탭에서 초록 체크가 떴는지 봅니다.
