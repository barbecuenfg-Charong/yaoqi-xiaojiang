"""从 IFAF 规则全文（已提取的纯文本）里抽出全部 PENALTY 行及其所属规则/条款。

用法：python -I extract_penalties.py <ifaf_b.txt> <输出文件>
输出为 UTF-8；每条带行号，供规则条目表逐条回查。
"""
import re
import sys


def main() -> None:
    src, dst = sys.argv[1], sys.argv[2]
    with open(src, encoding="utf-8", errors="replace") as f:
        lines = f.read().splitlines()

    rule = section = article = ""
    out = []
    skip = ("Page ", "Flag Football Rules 2023")
    for i, raw in enumerate(lines, 1):
        s = raw.strip()
        if not s or s.startswith(skip):
            continue
        m = re.match(r"RULE (\d+)\s+(.+)", s)
        if m:
            rule = f"R{m.group(1)} {m.group(2).strip()}"
            continue
        m = re.match(r"SECTION (\d+)\.\s+(.+)", s)
        if m:
            section = f"S{m.group(1)} {m.group(2).strip()}"
            continue
        m = re.match(r"ARTICLE (\d+)\.\s+(.+)", s)
        if m:
            article = f"A{m.group(1)} {m.group(2).strip()}"
            continue
        if s.startswith("PENALTY"):
            pen = s
            j = i  # 0-based index of the next line
            while (
                j < len(lines)
                and j - i < 2
                and lines[j].strip()
                and not lines[j].strip().startswith(("ARTICLE", "SECTION", "RULE", "AR ", "PENALTY"))
            ):
                pen += " " + lines[j].strip()
                j += 1
            ctx_lines = [
                x.strip()
                for x in lines[max(0, i - 5) : i - 1]
                if x.strip() and not x.strip().startswith(skip)
            ]
            out.append(
                f"L{i} | {rule} | {section} | {article}\n"
                f"   PENALTY: {pen}\n"
                f"   CTX: {' '.join(ctx_lines)[:420]}\n"
            )

    with open(dst, "w", encoding="utf-8") as f:
        f.write(f"total_penalty_lines={len(out)}\n\n")
        f.write("\n".join(out))
    print(f"penalties={len(out)}")


if __name__ == "__main__":
    main()
