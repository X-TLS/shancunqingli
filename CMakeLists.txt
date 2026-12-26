cmake_minimum_required(VERSION 3.16)
project(flash_cleaner LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(flash_cleaner
    src/main.cpp
    src/sysinfo.cpp
    src/report.cpp
)
target_include_directories(flash_cleaner PRIVATE include)
