# -*- coding: utf-8 -*-
"""하늘농사 — 제품 하나를 물어보고 data/products.json 에 추가한 뒤 GitHub 에 올립니다.

파이썬 표준 라이브러리만 씁니다. (외부 패키지 설치 필요 없음)
윈도우에서는 같은 폴더의 '제품추가.bat' 을 더블클릭하면 됩니다.
"""

import json
import os
import shutil
import subprocess
import sys
from datetime import datetime

BASE = os.path.dirname(os.path.abspath(__file__))
PRODUCTS_PATH = os.path.join(BASE, "data", "products.json")
IMAGES_DIR = os.path.join(BASE, "images")
SITE_URL = "https://schjym.github.io/haneul-nongsa/"

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass


def line(char="-", n=52):
    print(char * n)


def ask(prompt, default=""):
    label = prompt + (" [%s]" % default if default else "")
    try:
        value = input(label + " : ").strip()
    except EOFError:
        return default
    return value if value else default


def ask_required(prompt):
    while True:
        value = ask(prompt).strip()
        if value:
            return value
        print("  ! 꼭 적어야 합니다.")


def load_products():
    if not os.path.exists(PRODUCTS_PATH):
        print("data/products.json 을 찾지 못했습니다.")
        print("이 파일(제품추가.bat / add_product.py)은 홈페이지 폴더 안에 있어야 합니다.")
        sys.exit(1)
    with open(PRODUCTS_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, list):
        print("data/products.json 형식이 올바르지 않습니다. (목록이어야 합니다)")
        sys.exit(1)
    return data


def save_products(data):
    with open(PRODUCTS_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")


def parse_price(text):
    """'15000', '15,000원' → 15000. 비었거나 '가격 문의' → 0."""
    raw = text.replace(",", "").replace("원", "").replace(" ", "")
    if raw == "" or "문의" in text:
        return 0
    try:
        value = int(float(raw))
    except ValueError:
        return None
    return value if value >= 0 else None


def new_id(products, name):
    existing = {str(p.get("id", "")) for p in products}
    stamp = datetime.now().strftime("%m%d%H%M")
    base = "p" + stamp
    candidate = base
    n = 2
    while candidate in existing:
        candidate = "%s-%d" % (base, n)
        n += 1
    return candidate


def pick_image(products, product_id):
    """사진 경로를 물어보고 images/ 로 복사한 뒤 웹에서 쓸 경로를 돌려준다."""
    print()
    print("사진 파일의 경로를 넣으세요. (그냥 엔터를 치면 사진 없이 올라갑니다)")
    print("팁: 탐색기에서 사진을 이 창으로 끌어다 놓으면 경로가 자동으로 들어갑니다.")

    for _ in range(4):
        raw = ask("사진 경로").strip().strip('"').strip("'")
        if not raw:
            return ""
        path = os.path.expanduser(raw)
        if not os.path.isabs(path):
            path = os.path.join(os.getcwd(), path)
        if not os.path.isfile(path):
            print("  ! 그 경로에 파일이 없습니다: %s" % raw)
            continue

        ext = os.path.splitext(path)[1].lower()
        if ext not in (".jpg", ".jpeg", ".png", ".webp", ".gif"):
            print("  ! 사진 파일(jpg, png, webp, gif)만 됩니다.")
            continue

        if not os.path.isdir(IMAGES_DIR):
            os.makedirs(IMAGES_DIR)

        filename = product_id + ext
        target = os.path.join(IMAGES_DIR, filename)
        shutil.copyfile(path, target)
        print("  사진을 images/%s 로 복사했습니다." % filename)
        return "images/" + filename

    print("  사진 없이 올라갑니다.")
    return ""


def run_git(args):
    return subprocess.run(
        ["git"] + args,
        cwd=BASE,
        capture_output=True,
        text=True,
    )


def sync_from_github():
    """다른 곳(관리자 화면 등)에서 먼저 올린 내용을 받아온다."""
    fetch = run_git(["fetch", "origin", "gh-pages"])
    if fetch.returncode != 0:
        print("  ! GitHub 에서 최신 내용을 받지 못했습니다. 지금 있는 파일로 계속합니다.")
        return
    run_git(["pull", "--rebase", "--autostash", "origin", "gh-pages"])


def main():
    line("=")
    print("  하늘농사 — 제품 추가")
    line("=")

    if not os.path.isdir(os.path.join(BASE, ".git")):
        print()
        print("이 폴더는 GitHub 저장소가 아닙니다.")
        print("README.md 의 '처음 한 번만 하는 준비' 를 먼저 해 주세요.")
        sys.exit(1)

    if run_git(["rev-parse", "--is-inside-work-tree"]).returncode != 0:
        print("git 을 찾지 못했습니다. GitHub Desktop 에서 직접 커밋해 주세요.")
        sys.exit(1)

    sync_from_github()
    products = load_products()

    print()
    print("지금 올라가 있는 제품: %d개" % len(products))
    for p in products:
        opts = p.get("options")
        if isinstance(opts, list) and opts:
            parts = []
            for o in opts:
                if not isinstance(o, dict):
                    continue
                o_price = int(o.get("price", 0) or 0)
                label = (
                    "%s원" % format(o_price, ",")
                    if o_price > 0
                    else (o.get("priceText") or "가격 문의")
                )
                parts.append("%s %s" % (o.get("unit", ""), label))
            price = " / ".join(parts)
        else:
            price = p.get("priceText") or (
                "%s원" % format(int(p.get("price", 0)), ",") if int(p.get("price", 0) or 0) > 0 else "가격 문의"
            )
        print("  - %s %s / %s" % (p.get("name", "?"), p.get("unit", ""), price))
    print()

    name = ask_required("제품 이름 (예: 건고추)")
    product_id = new_id(products, name)
    unit = ask("단위 (예: 1kg, 500g)")

    price = None
    while price is None:
        raw_price = ask("가격 (숫자만. 모르면 그냥 엔터 → '가격 문의')")
        price = parse_price(raw_price)
        if price is None:
            print("  ! 숫자로 적어 주세요. 예: 15000")

    desc = ask("짧은 설명 (예: 해를 듬뿍 받고 잘 말린 국산 건고추입니다)")

    # ── 용량별 가격 (선택) ─────────────────────────────
    print()
    print("용량별로 가격을 따로 넣을 수 있습니다. (예: 1kg, 500g, 3kg)")
    print("안 넣으려면 그냥 엔터를 치면 됩니다.")
    options = []
    while len(options) < 8:
        opt_unit = ask("추가할 용량 (예: 500g, 그만하려면 엔터)")
        if not opt_unit:
            break
        opt_price = None
        while opt_price is None:
            raw_opt = ask("%s 가격 (숫자만. 모르면 엔터 → '가격 문의')" % opt_unit)
            opt_price = parse_price(raw_opt)
            if opt_price is None:
                print("  ! 숫자로 적어 주세요. 예: 8000")
        options.append({
            "unit": opt_unit,
            "price": opt_price,
            "priceText": "" if opt_price > 0 else "가격 문의",
        })

    if options:
        # 앞에서 넣은 단위·가격도 목록의 첫 줄로 함께 넣는다
        options.insert(0, {
            "unit": unit,
            "price": price,
            "priceText": "" if price > 0 else "가격 문의",
        })

    image = pick_image(products, product_id)

    product = {
        "id": product_id,
        "name": name,
        "unit": unit,
        "price": price,
        "priceText": "" if price > 0 else "가격 문의",
        "desc": desc,
        "image": image,
        "soldout": False,
        "visible": True,
    }
    if options:
        product["options"] = options

    products.append(product)
    save_products(products)

    print()
    print("data/products.json 에 추가했습니다: %s" % name)

    # ── GitHub 에 올리기 ──────────────────────────────
    run_git(["add", "-A"])
    commit = run_git(["commit", "-m", "제품 추가: %s" % name])
    if commit.returncode != 0:
        if "nothing to commit" in (commit.stdout + commit.stderr):
            print("바뀐 내용이 없어 커밋은 건너뜁니다.")
        else:
            print("커밋하지 못했습니다:")
            print((commit.stderr or commit.stdout).strip())
            return

    # 사이트가 게시되는 gh-pages 브랜치로 올린다
    push = run_git(["push", "origin", "HEAD:gh-pages"])
    if push.returncode != 0:
        print("GitHub 에 올리지 못했습니다(커밋은 이 컴퓨터에 남아 있습니다).")
        print((push.stderr or push.stdout).strip())
        print()
        print("인터넷 연결을 확인하고 GitHub Desktop 에서 'Push origin' 을 눌러 주세요.")
        return

    # main 브랜치도 같은 커밋을 가리키게 맞춰 둔다 (사본)
    run_git(["push", "--force", "origin", "HEAD:main"])

    print()
    line("=")
    print("  완료! 제품이 올라갔습니다.")
    print("  사이트: %s" % SITE_URL)
    print("  사이트에 보이기까지 1~2분쯤 걸립니다.")
    line("=")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n취소했습니다.")
    except Exception as exc:  # 초보 사용자를 위해 마지막에 한 번 더 붙잡아 준다
        print("\n문제가 생겼습니다: %s" % exc)
        print("이 화면을 캡처해서 알려 주시면 도와드릴 수 있습니다.")
    finally:
        try:
            input("\n엔터를 누르면 끝납니다...")
        except Exception:
            pass
