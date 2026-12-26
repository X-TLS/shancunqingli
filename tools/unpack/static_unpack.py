#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
static_unpack.py — 一键纯静态解包脚本（不执行任何样本代码）。
功能：
  1) 解析外层 makeself 头（skip=46），提取并解压 gzip 流 -> stage1 ELF
  2) 解析第 2 层 NRV2E 块表（偏移 0x100 起的 12 字节块头 <u_len, c_len, method=8>），解压全部块
  3) 拼接块并修复被壳覆盖的前 3 字节 ELF 魔数 -> original_unpacked ELF

用法：
    python static_unpack.py <输入.sh> <输出目录>
"""
import os, sys, gzip, struct, hashlib
from nrv2e_decode import nrv2e_decode

def unpack_sh(sh_path, out_dir):
    b = open(sh_path, 'rb').read()
    os.makedirs(out_dir, exist_ok=True)
    # 严格按 \n (0x0a) 切分 shell 行（不能用 splitlines，否则二进制里的 \r 会被误算成换行）
    skip_line = None
    for i in range(80):
        nl = b.find(b'\n', pos_start := 0 if i == 0 else nl + 1)
        if nl < 0:
            break
        line_start = 0 if i == 0 else prev_end + 1
        line = b[line_start:nl]
        prev_end = nl
        s = line.decode('latin1', 'replace').strip()
        if s.startswith('skip='):
            skip_line = int(s.split('=', 1)[1].strip().strip('"\''))
            # tail -n +skip 从第 skip 行开始（1-indexed），因此跳过 skip-1 个换行
            p = 0
            for _ in range(skip_line - 1):
                p = b.find(b'\n', p) + 1
            pos = p
            break
    if skip_line is None:
        raise ValueError('未找到 skip= 变量，非预期 makeself 头')
    payload_gz = b[pos:]
    stage1 = gzip.decompress(payload_gz)
    p1 = os.path.join(out_dir, 'stage1_elf_aarch64.bin')
    open(p1, 'wb').write(stage1)
    print('[1] makeself skip=%d -> gzip 解压 %d B (stage1 sha256 %s)' % (
        skip_line, len(stage1), hashlib.sha256(stage1).hexdigest()))

    # 第 2 层块表：从 0x100 起顺序读取块头，直到 c_len==0 或越界
    off = 0x100
    parts = []
    idx = 0
    while off + 12 <= len(stage1):
        u_len, c_len, method = struct.unpack_from('<III', stage1, off)
        if u_len == 0 or method != 8 or off + 12 + c_len > len(stage1):
            break
        # 排除解压桩自身的参数块（位于文件尾部，u_len 很小且不在连续前段）
        if c_len > 0x2000000 or u_len > 0x2000000:
            break
        d, used = nrv2e_decode(stage1[off + 12:off + 12 + c_len], max_out=u_len + 16)
        assert len(d) == u_len, '块 %d 长度不匹配: %#x != %#x' % (idx, len(d), u_len)
        open(os.path.join(out_dir, 'unpack_blk%d.bin' % idx), 'wb').write(d)
        print('[2] blk%d off=%#x u=%#x c=%#x -> 解压 %d B OK' % (idx, off, u_len, c_len, len(d)))
        parts.append(d)
        off = off + 12 + c_len
        idx += 1
        if idx >= 4:
            break
    orig = bytearray(b''.join(parts))
    orig[0:4] = b'\x7fELF'   # 修复被壳覆盖的魔数前 3 字节
    out_elf = os.path.join(out_dir, 'original_unpacked_elf_aarch64.bin')
    open(out_elf, 'wb').write(orig)
    print('[3] 重组原始 ELF %d B -> %s (sha256 %s)' % (
        len(orig), out_elf, hashlib.sha256(orig).hexdigest()))
    return out_elf

if __name__ == '__main__':
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(1)
    unpack_sh(sys.argv[1], sys.argv[2])
