#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
decrypt_strings_static.py — 纯静态字符串解密脚本（AArch64 指令仿真器解释执行解密函数，不运行样本）。
输入：original_unpacked_elf_aarch64.bin
输出：decrypted_strings_all.txt（UTF-8 明文字符串及对应调用点 VA）

用法：
    python decrypt_strings_static.py <original_unpacked_elf.bin> <输出.txt>
"""
import os, sys
from capstone import *
from capstone.arm64 import *

M32 = 0xFFFFFFFF
M64 = 0xFFFFFFFFFFFFFFFF

class Emulator:
    def __init__(self, img):
        self.img = img
        self.mem = bytearray(len(img) + 0x200000)
        self.mem[:len(img)] = img
        self.md = Cs(CS_ARCH_ARM64, CS_MODE_ARM)
        self.md.skipdata = True
        self.code_cache = {}

    def get_code(self, start, size):
        if start not in self.code_cache:
            d = {}
            for ins in self.md.disasm(self.img[start:start + size], start):
                d[ins.address] = (ins.mnemonic, ins.op_str)
            self.code_cache[start] = d
        return self.code_cache[start]

    def run(self, func_va, x0, x1, max_steps=300000):
        code = dict(self.get_code(func_va, 0x1000))
        x = [0] * 32
        x[0], x[1] = x0, x1
        sp = 0x15c8000
        x[30] = 0xdead0000
        fl = {'C': 0, 'Z': 0, 'N': 0}

        def reg(r):
            r = r.strip()
            if r == 'sp': return sp
            if r in ('lr',): return x[30]
            if r in ('zr', 'wzr', 'xzr'): return 0
            i = int(r[1:])
            return x[i] if r[0] == 'x' else (x[i] & M32)

        def setreg(r, v):
            nonlocal sp
            r = r.strip()
            if r == 'sp': sp = v & M64; return
            if r in ('zr', 'wzr', 'xzr'): return
            i = int(r[1:])
            if r[0] == 'x': x[i] = v & M64
            else: x[i] = v & M32

        def split_ops(s):
            out, cur, d = [], '', 0
            for ch in s:
                if ch == '[': d += 1
                if ch == ']': d -= 1
                if ch == ',' and d == 0:
                    out.append(cur.strip()); cur = ''
                else: cur += ch
            if cur.strip(): out.append(cur.strip())
            return out

        def imm(s): return int(s.strip().lstrip('#'), 0)
        def sx(v, bits):
            v &= (1 << bits) - 1
            return v - (1 << bits) if v & (1 << (bits - 1)) else v

        def pm(o, i):
            m = o[i]
            post = imm(o[i + 1]) if i + 1 < len(o) and o[i + 1].startswith('#') else None
            ins_ = m[m.index('[') + 1:m.index(']')]
            ps = [p.strip() for p in ins_.split(',')]
            b = ps[0]; a = reg(b)
            if len(ps) > 1:
                if ps[1].startswith('#'): a += imm(ps[1])
                else:
                    v = reg(ps[1])
                    if ps[1][0] == 'w': v = sx(v, 32)
                    if len(ps) > 2 and ps[2].startswith('lsl'): v <<= int(ps[2].split('#')[1], 0)
                    a += v
            wb = (b, a) if m.endswith('!') else ((b, a + post) if post is not None else None)
            return a, wb

        def do_wb(wb):
            if wb: setreg(wb[0], wb[1])

        pc = func_va; steps = 0
        while True:
            steps += 1
            if steps > max_steps: raise RuntimeError('step limit')
            if pc == 0xdead0000: break
            if pc not in code:
                code.update(self.get_code(pc, 0x400))
                if pc not in code: raise RuntimeError('no code %#x' % pc)
            mn, ops = code[pc]; o = split_ops(ops); nxt = pc + 4
            if mn == 'b': nxt = int(o[0].lstrip('#'), 16)
            elif mn == 'ret':
                nxt = x[30]
                if nxt == 0xdead0000: break
            elif mn == 'b.eq':
                if fl['Z']: nxt = int(o[0].lstrip('#'), 16)
            elif mn == 'b.ne':
                if not fl['Z']: nxt = int(o[0].lstrip('#'), 16)
            elif mn == 'b.gt':
                if not fl['Z'] and fl['N'] == 0: nxt = int(o[0].lstrip('#'), 16)
            elif mn == 'b.ge':
                if fl['N'] == 0: nxt = int(o[0].lstrip('#'), 16)
            elif mn == 'b.lt':
                if fl['N'] == 1: nxt = int(o[0].lstrip('#'), 16)
            elif mn == 'b.le':
                if fl['Z'] or fl['N'] == 1: nxt = int(o[0].lstrip('#'), 16)
            elif mn == 'b.hi':
                if fl['C'] and not fl['Z']: nxt = int(o[0].lstrip('#'), 16)
            elif mn == 'b.hs':
                if fl['C']: nxt = int(o[0].lstrip('#'), 16)
            elif mn == 'b.lo':
                if not fl['C']: nxt = int(o[0].lstrip('#'), 16)
            elif mn == 'b.ls':
                if (not fl['C']) or fl['Z']: nxt = int(o[0].lstrip('#'), 16)
            elif mn == 'cbz':
                if (reg(o[0]) & (M32 if o[0][0] == 'w' else M64)) == 0: nxt = int(o[1].lstrip('#'), 16)
            elif mn == 'cbnz':
                if (reg(o[0]) & (M32 if o[0][0] == 'w' else M64)) != 0: nxt = int(o[1].lstrip('#'), 16)
            elif mn == 'tbz':
                if not ((reg(o[0]) >> imm(o[1])) & 1): nxt = int(o[2].lstrip('#'), 16)
            elif mn == 'tbnz':
                if (reg(o[0]) >> imm(o[1])) & 1: nxt = int(o[2].lstrip('#'), 16)
            elif mn == 'mov':
                setreg(o[0], reg(o[1]) if not o[1].startswith('#') else imm(o[1]))
            elif mn == 'movk':
                v = imm(o[1]); sh = int(o[2].split('#')[1], 0) if len(o) > 2 else 0
                m = ~(0xffff << sh) & (M32 if o[0][0] == 'w' else M64)
                setreg(o[0], (reg(o[0]) & m) | (v << sh))
            elif mn == 'mvn':
                setreg(o[0], ~reg(o[1]) & (M32 if o[0][0] == 'w' else M64))
            elif mn == 'neg':
                setreg(o[0], (-reg(o[1])) & (M32 if o[0][0] == 'w' else M64))
            elif mn in ('add', 'sub', 'adds', 'subs'):
                w = o[0][0] == 'w'; m = M32 if w else M64
                a = reg(o[1]); b = imm(o[2]) if o[2].startswith('#') else reg(o[2])
                if len(o) > 3 and o[2] and not o[2].startswith('#') and 'lsl' in o[3]:
                    b = (b << int(o[3].split('#')[1], 0)) & m
                r = (a + b) & m if mn in ('add', 'adds') else (a - b) & m
                if mn in ('adds', 'subs'):
                    fl['C'] = 1 if ((a & m) + (b & m) > m if mn == 'adds' else (a & m) >= (b & m)) else 0
                    fl['Z'] = 1 if r == 0 else 0; fl['N'] = (r >> (31 if w else 63)) & 1
                setreg(o[0], r)
            elif mn == 'cmp':
                w = o[0][0] == 'w'; m = M32 if w else M64
                a = reg(o[0]) & m; b = (imm(o[1]) if o[1].startswith('#') else reg(o[1])) & m
                r = (a - b) & m
                fl['C'] = 1 if a >= b else 0; fl['Z'] = 1 if r == 0 else 0; fl['N'] = (r >> (31 if w else 63)) & 1
            elif mn == 'cmn':
                w = o[0][0] == 'w'; m = M32 if w else M64
                a = reg(o[0]) & m; b = imm(o[1]) & m; r = (a + b) & m
                fl['C'] = 1 if a + b > m else 0; fl['Z'] = 1 if r == 0 else 0; fl['N'] = (r >> (31 if w else 63)) & 1
            elif mn == 'mul':
                setreg(o[0], (reg(o[1]) * reg(o[2])) & (M32 if o[0][0] == 'w' else M64))
            elif mn == 'umull':
                setreg(o[0], (reg(o[1]) & M32) * (reg(o[2]) & M32) & M64)
            elif mn == 'umulh':
                setreg(o[0], (((reg(o[1]) & M64) * (reg(o[2]) & M64)) >> 64) & M64)
            elif mn == 'msub':
                setreg(o[0], (reg(o[3]) - reg(o[1]) * reg(o[2])) & (M32 if o[0][0] == 'w' else M64))
            elif mn == 'madd':
                setreg(o[0], (reg(o[3]) + reg(o[1]) * reg(o[2])) & (M32 if o[0][0] == 'w' else M64))
            elif mn == 'lsr':
                setreg(o[0], (reg(o[1]) >> imm(o[2])) & (M32 if o[0][0] == 'w' else M64))
            elif mn == 'lsl':
                setreg(o[0], (reg(o[1]) << imm(o[2])) & (M32 if o[0][0] == 'w' else M64))
            elif mn == 'asr':
                w = o[0][0] == 'w'
                setreg(o[0], (sx(reg(o[1]), 32 if w else 64) >> imm(o[2])) & (M32 if w else M64))
            elif mn in ('eor', 'eon', 'and', 'orr', 'orn', 'bic'):
                w = o[0][0] == 'w'; m = M32 if w else M64
                a = reg(o[1]); b = imm(o[2]) if o[2].startswith('#') else reg(o[2])
                if mn == 'eor': r = a ^ b
                elif mn == 'eon': r = a ^ (~b & m)
                elif mn == 'and': r = a & b
                elif mn == 'orr': r = a | b
                elif mn == 'orn': r = a | (~b & m)
                else: r = a & (~b & m)
                setreg(o[0], r & m)
            elif mn == 'bfi':
                m = M32 if o[0][0] == 'w' else M64
                mask = ((1 << imm(o[3])) - 1) << imm(o[2])
                setreg(o[0], ((reg(o[0]) & ~mask) | ((reg(o[1]) << imm(o[2])) & mask)) & m)
            elif mn == 'bfxil':
                mask = ((1 << imm(o[3])) - 1)
                setreg(o[0], (reg(o[0]) & ~mask) | (reg(o[1]) & mask))
            elif mn == 'ubfx':
                setreg(o[0], (reg(o[1]) >> imm(o[2])) & ((1 << imm(o[3])) - 1))
            elif mn == 'sxtw':
                setreg(o[0], sx(reg(o[1]), 32) & M64)
            elif mn in ('ldr', 'ldrb', 'ldurb', 'ldrh', 'ldrsb'):
                sz = 1 if 'b' in mn else (2 if 'h' in mn else (4 if o[0][0] == 'w' else 8))
                a, wb = pm(o, 1); v = int.from_bytes(self.mem[a:a + sz], 'little')
                setreg(o[0], v); do_wb(wb)
            elif mn in ('str', 'strb', 'strh'):
                sz = 1 if 'b' in mn else (2 if 'h' in mn else (4 if o[0][0] == 'w' else 8))
                a, wb = pm(o, 1)
                self.mem[a:a + sz] = (reg(o[0]) & ((1 << (8 * sz)) - 1)).to_bytes(sz, 'little'); do_wb(wb)
            elif mn == 'stp':
                sz = 4 if o[0][0] == 'w' else 8
                a, wb = pm(o, 2)
                self.mem[a:a + sz] = reg(o[0]).to_bytes(sz, 'little')
                self.mem[a + sz:a + 2 * sz] = reg(o[1]).to_bytes(sz, 'little'); do_wb(wb)
            elif mn == 'ldp':
                sz = 4 if o[0][0] == 'w' else 8
                a, wb = pm(o, 2)
                setreg(o[0], int.from_bytes(self.mem[a:a + sz], 'little'))
                setreg(o[1], int.from_bytes(self.mem[a + sz:a + 2 * sz], 'little')); do_wb(wb)
            elif mn == 'adrp':
                setreg(o[0], int(o[1].lstrip('#'), 16))
            elif mn == 'adr':
                setreg(o[0], int(o[1].lstrip('#'), 16))
            elif mn in ('nop', 'bti', 'paciasp', 'autiasp'):
                pass
            else:
                raise RuntimeError('unhandled %s %s at %#x' % (mn, ops, pc))
            pc = nxt


def decrypt_table(img, func_va, table_va):
    snap = bytearray(len(img) + 0x200000)
    snap[:len(img)] = img
    em = Emulator(img)
    em.mem = bytearray(snap)
    DST = 0x15b4000
    try:
        em.run(func_va, DST, table_va)
    except Exception:
        return None
    out = bytes(em.mem[DST:DST + 400])
    e = out.find(b'\x00')
    return out[:e if e > 0 else 200]


if __name__ == '__main__':
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(1)
    img = open(sys.argv[1], 'rb').read()
    # 定位特征：add x11, x1, #imm 后的 ldrb/strb 解密循环函数，通过 bl 目标收集
    md = Cs(CS_ARCH_ARM64, CS_MODE_ARM); md.skipdata = True
    allins = [(i.address, i.mnemonic, i.op_str) for i in md.disasm(img[0x480000:0x15269a0], 0x480000)]
    idx_of = {a: i for i, (a, m, o) in enumerate(allins)}
    bl_targets = sorted(set(int(o[1:], 16) for a, m, o in allins if m == 'bl' and o.startswith('#')))
    dec_funcs = {}
    for t in bl_targets:
        if t not in idx_of: continue
        i = idx_of[t]
        keylen = None
        for j in range(i, min(i + 400, len(allins))):
            aa, mm, oo = allins[j]
            if mm == 'add' and oo.startswith('x11, x1, #'):
                keylen = int(oo.split('#')[1], 0)
            if mm == 'ret': break
        if keylen: dec_funcs[t] = keylen
    results = {}
    for a, m, o in allins:
        if m != 'bl' or not o.startswith('#'): continue
        t = int(o[1:], 16)
        if t not in dec_funcs: continue
        # 向前找 adrp+add 计算 x1
        table = None
        for j in range(max(0, idx_of[a] - 1), max(0, idx_of[a] - 60), -1):
            aa, mm, oo = allins[j]
            if mm in ('bl', 'b'): break
            if mm == 'adrp':
                reg = oo.split(', ')[0]
                if reg == 'x1':
                    page = int(oo.split(', ')[1].lstrip('#'), 16)
                    nx = allins[j + 1]
                    if nx[1] == 'add' and nx[2].startswith('x1,'):
                        try: table = page + int(nx[2].split(', ')[2].lstrip('#'), 0)
                        except Exception: pass
    # 上面循环只记录最后一个 table，改为按 (func, table) 去重执行
    pairs = []
    for i, (a, m, o) in enumerate(allins):
        if m != 'bl' or not o.startswith('#'): continue
        t = int(o[1:], 16)
        if t not in dec_funcs: continue
        for j in range(max(0, i - 1), max(0, i - 60), -1):
            aa, mm, oo = allins[j]
            if mm in ('bl', 'b'): break
            if mm == 'adrp' and oo.startswith('x1,'):
                page = int(oo.split(', ')[1].lstrip('#'), 16)
                nx = allins[j + 1]
                if nx[1] == 'add' and nx[2].startswith('x1,'):
                    try:
                        tb = page + int(nx[2].split(', ')[2].lstrip('#'), 0)
                        pairs.append((a, t, tb))
                    except Exception: pass
                break
    seen = {}
    for a, t, tb in pairs:
        s = decrypt_table(img, t, tb)
        if s and s not in seen:
            seen[s] = a
    lines = []
    for s, a in sorted(seen.items(), key=lambda kv: kv[1]):
        try: txt = s.decode('utf-8')
        except Exception:
            try: txt = s.decode('gbk')
            except Exception: txt = repr(s)
        lines.append('0x%x\t%r' % (a, txt))
    open(sys.argv[2], 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    print('解密出 %d 条唯一字符串 -> %s' % (len(lines), sys.argv[2]))
