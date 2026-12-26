#pragma once
// common.h — 净化可用版公共声明
// 定位：原样本“去除远程上传与信息窃取”的良性重构工程。
// 同时剔除了分区擦除、rm -rf 删除、关机重启等破坏性动作（否则任何残余格机代码仍会损坏设备）。
// 本工程没有任何网络 socket 调用、不读取其它 App 的私有目录、不执行外部 shell 命令。

#include <cstdint>
#include <cstddef>
#include <string>
#include <vector>

namespace clean {

// 基本设备/系统概览（只含公开非敏感系统信息，不含账号、定位、支付或证件数据）
struct SystemOverview {
    std::string os_name;
    std::string kernel_release;
    std::string machine_arch;
    unsigned    cpu_cores = 0;
};

// 收集本机公开系统信息（非隐私）
SystemOverview collect_system_overview();

// 生成纯文本报告
std::string build_report_text(const SystemOverview& info);

// 仅把报告写到用户显式指定的本地路径；禁止覆盖系统目录或块设备节点。
bool save_report_local(const std::string& path, const std::string& content, std::string& err);

// 路径安全检查：拒绝 /dev/、/proc/、/sys/、盘符根目录、含 ".." 的跨目录跳转等危险目标
bool is_safe_output_path(const std::string& path, std::string& reason);

} // namespace clean
