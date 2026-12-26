#include "common.h"

#include <thread>

#if defined(__linux__) || defined(__ANDROID__)
  #include <sys/utsname.h>
  #include <unistd.h>
#elif defined(_WIN32)
  #ifndef NOMINMAX
    #define NOMINMAX
  #endif
  #include <windows.h>
#endif

namespace clean {

SystemOverview collect_system_overview() {
    SystemOverview info;
    info.cpu_cores = std::thread::hardware_concurrency();

#if defined(__ANDROID__)
    info.os_name = "Android";
    struct utsname u;
    if (::uname(&u) == 0) {
        info.kernel_release = u.release;
        info.machine_arch   = u.machine;
    }
#elif defined(__linux__)
    info.os_name = "Linux";
    struct utsname u;
    if (::uname(&u) == 0) {
        info.kernel_release = u.release;
        info.machine_arch   = u.machine;
    }
#elif defined(_WIN32)
    info.os_name = "Windows";
    SYSTEM_INFO si;
    ::GetNativeSystemInfo(&si);
    switch (si.wProcessorArchitecture) {
        case PROCESSOR_ARCHITECTURE_AMD64: info.machine_arch = "x86_64"; break;
        case PROCESSOR_ARCHITECTURE_ARM64: info.machine_arch = "arm64"; break;
        case PROCESSOR_ARCHITECTURE_INTEL: info.machine_arch = "x86"; break;
        default: info.machine_arch = "unknown"; break;
    }
    info.kernel_release = "NT kernel";
#else
    info.os_name = "Unknown";
#endif
    return info;
}

} // namespace clean
