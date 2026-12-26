#include "common.h"

#include <cstdio>
#include <fstream>
#include <sstream>

namespace clean {

std::string build_report_text(const SystemOverview& info) {
    std::ostringstream os;
    os << "本地系统概览报告（净化可用版）\n";
    os << "==============================\n";
    os << "系统平台  : " << info.os_name << "\n";
    os << "内核版本  : " << info.kernel_release << "\n";
    os << "硬件架构  : " << info.machine_arch << "\n";
    os << "CPU 线程数: " << info.cpu_cores << "\n";
    os << "\n已内置约束：\n";
    os << "  - 无网络连接 / 无远程上传\n";
    os << "  - 不读取其它应用私有目录或账户凭据\n";
    os << "  - 无分区擦除 / 无文件删除 / 无开关机操作\n";
    return os.str();
}

bool is_safe_output_path(const std::string& path, std::string& reason) {
    if (path.empty()) {
        reason = "路径为空";
        return false;
    }
    if (path.find("..") != std::string::npos) {
        reason = "路径包含 '..' 跳转，已拒绝";
        return false;
    }
    // 禁止写入设备节点与内核伪文件系统
    const char* forbidden_prefixes[] = { "/dev/", "/proc/", "/sys/", "/system/" };
    for (const char* p : forbidden_prefixes) {
        const std::string pre(p);
        if (path.compare(0, pre.size(), pre) == 0) {
            reason = "禁止写入设备/系统路径: " + pre;
            return false;
        }
    }
    return true;
}

bool save_report_local(const std::string& path, const std::string& content, std::string& err) {
    if (!is_safe_output_path(path, err)) return false;
    std::ofstream ofs(path, std::ios::binary | std::ios::trunc);
    if (!ofs) {
        err = "无法打开目标文件进行写入";
        return false;
    }
    ofs.write(content.data(), static_cast<std::streamsize>(content.size()));
    ofs.flush();
    if (!ofs) {
        err = "写入文件时发生错误";
        return false;
    }
    return true;
}

} // namespace clean
