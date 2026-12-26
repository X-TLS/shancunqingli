#include "common.h"
#include <cstdio>
#include <cstring>
#include <string>

using namespace clean;

static void print_help() {
    std::printf("clean_report — 净化可用版本地系统报告工具\n");
    std::printf("用法:\n");
    std::printf("  clean_report                      仅在终端打印本机概览，不写文件\n");
    std::printf("  clean_report --out <文件路径>      将报告另存到指定本地文件\n");
    std::printf("  clean_report --self-test          自检危险路径拦截并返回结果\n");
    std::printf("  clean_report --help               显示帮助\n");
    std::printf("说明: 本程序无网络上传、无隐私窃取、无擦除或删除操作。\n");
}

int main(int argc, char** argv) {
    std::string out_path;
    bool self_test = false;

    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        if (a == "--help" || a == "-h") {
            print_help();
            return 0;
        } else if (a == "--out" && i + 1 < argc) {
            out_path = argv[++i];
        } else if (a == "--self-test") {
            self_test = true;
        } else {
            std::fprintf(stderr, "未知参数: %s\n", a.c_str());
            print_help();
            return 2;
        }
    }

    if (self_test) {
        std::string reason;
        bool bad1 = is_safe_output_path("/dev/block/sda", reason);
        bool bad2 = is_safe_output_path("../escape.txt", reason);
        bool ok_local = is_safe_output_path("./local_report.txt", reason);
        bool pass = (!bad1 && !bad2 && ok_local);
        std::printf("SELF-TEST %s (blocked /dev=%d, blocked ..=%d, allow local=%d)\n",
                    pass ? "PASS" : "FAIL", bad1 ? 0 : 1, bad2 ? 0 : 1, ok_local ? 1 : 0);
        return pass ? 0 : 1;
    }

    SystemOverview info = collect_system_overview();
    std::string text = build_report_text(info);

    std::fwrite(text.data(), 1, text.size(), stdout);
    std::fflush(stdout);

    if (!out_path.empty()) {
        std::string err;
        if (!save_report_local(out_path, text, err)) {
            std::fprintf(stderr, "保存报告失败: %s\n", err.c_str());
            return 1;
        }
        std::printf("\n报告已保存到: %s\n", out_path.c_str());
    }
    return 0;
}
