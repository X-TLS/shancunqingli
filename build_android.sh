#!/system/bin/sh
# Android AArch64 构建（需要 Android NDK 的 clang++）
set -e
NDK_CLANGXX="${NDK_CLANGXX:-aarch64-linux-android24-clang++}"
mkdir -p build
$NDK_CLANGXX -std=c++17 -O2 -Wall -Iinclude src/main.cpp src/sysinfo.cpp src/report.cpp -o build/flash_cleaner
echo "built build/flash_cleaner"
