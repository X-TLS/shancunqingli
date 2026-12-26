#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
nrv2e_decode.py — NRV2E 变体解码器（纯 Python 静态字节运算）。
严格对应样本第 2 层 ELF 中 0x1c541c0 处的解码器语义：
- MSB-first 位流（32 位小端字），w4 耗尽（移位后为 0）时 adcs 装载新 32 位字并带入进位 1。
- 偏移量 w5 只在函数入口初始化为 -1 一次；长度 < 3 的路径复用上一次偏移量（NRV2E 特征）。
"""
import sys

M = 0xFFFFFFFF


class BitReader:
    def __init__(self, src):
        self.src = src
        self.pos = 0
        self.w4 = 0x80000000

    def bit(self):
        c = (self.w4 >> 31) & 1
        self.w4 = (self.w4 << 1) & M
        if self.w4 == 0:
            if self.pos + 4 > len(self.src):
                raise EOFError('bitstream exhausted at %d' % self.pos)
            word = int.from_bytes(self.src[self.pos:self.pos + 4], 'little')
            self.pos += 4
            c = (word >> 31) & 1
            self.w4 = ((word << 1) | 1) & M
        return c


def nrv2e_decode(src, max_out=300_000_000):
    br = BitReader(src)
    dst = bytearray()
    n = len(src)
    w5 = 0xFFFFFFFF
    while True:
        if br.bit():
            if br.pos >= n:
                raise EOFError('literal past end')
            dst.append(src[br.pos])
            br.pos += 1
            if len(dst) > max_out:
                raise OverflowError
            continue

        w1 = 1
        w1 = ((w1 << 1) + br.bit()) & M
        while True:
            if br.bit() == 1:
                break
            w1 = (w1 - 1) & M
            w1 = ((w1 << 1) + br.bit()) & M
            w1 = ((w1 << 1) + br.bit()) & M
        w1_small = w1 < 3
        w3 = (w1 - 3) & M
        if not w1_small:
            if br.pos >= n:
                raise EOFError('offset byte past end')
            b = src[br.pos]
            br.pos += 1
            raw = ((w3 << 8) | b) & M
            w5 = (~raw) & M
            if w5 == 0:
                break
            odd = w5 & 1
            w5 = (w5 >> 1) | (0x80000000 if (w5 & 0x80000000) else 0)
            w1 = 0
            if odd:
                w1 = (br.bit() + 2) & M
            else:
                w1 = 1
                if br.bit() == 1:
                    w1 = ((w1 << 1) + br.bit() + 2) & M
                else:
                    while True:
                        w1 = ((w1 << 1) + br.bit()) & M
                        if br.bit() == 1:
                            break
                    w1 = (w1 + 4) & M
        else:
            if br.bit() == 1:
                w1 = (br.bit() + 2) & M
            else:
                w1 = 1
                if br.bit() == 1:
                    w1 = ((w1 << 1) + br.bit() + 2) & M
                else:
                    while True:
                        w1 = ((w1 << 1) + br.bit()) & M
                        if br.bit() == 1:
                            break
                    w1 = (w1 + 4) & M

        c = 1 if (w5 + 0x500) > M else 0
        if c == 0:
            w1 = (w1 + 1) & M

        if w1 == 0:
            continue
        off = w5 - (1 << 32) if (w5 & 0x80000000) else w5
        start = len(dst) + off
        if start < 0 or start >= len(dst):
            raise ValueError('bad backref off=%d len=%d out=%d' % (off, w1, len(dst)))
        for i in range(w1):
            dst.append(dst[start + i])
        if len(dst) > max_out:
            raise OverflowError
    return bytes(dst), br.pos


if __name__ == '__main__':
    if len(sys.argv) < 3:
        print('用法: python nrv2e_decode.py <压缩流.bin> <输出.bin> [最大输出字节]')
        sys.exit(1)
    data = open(sys.argv[1], 'rb').read()
    cap = int(sys.argv[3]) if len(sys.argv) > 3 else 300_000_000
    out, used = nrv2e_decode(data, max_out=cap)
    open(sys.argv[2], 'wb').write(out)
    print('decoded %d bytes (consumed %d) -> %s' % (len(out), used, sys.argv[2]))
