#include "cl_harness.h"
#include <stdint.h>
volatile int filter_mode_v = 0;
int filter_mode = 0;
CL_NOINLINE int process(int x) { if (filter_mode == 2) return x * 3; return x + 1; }
TEST(passes) { EXPECT_EQ(2 + 2, 4); EXPECT_NEAR(0.1f + 0.2f, 0.3f, 1e-6f); EXPECT_TRUE(1); }
TEST(fails) { EXPECT_EQ(3, 4); EXPECT_NEAR(1.0f, 1.5f, 0.1f); }
TEST(external) { SIM_EXTERNAL_WRITE("filter_mode", 2); EXPECT_EQ(process(5), 15); }
static const cl_test_t tests[] = { {"passes", cl_test_passes}, {"fails", cl_test_fails}, {"external", cl_test_external} };
int main(void) {
  float buf[8]; for (int i = 0; i < 8; i++) buf[i] = i * 0.5f;
  CL_BENCH_BEGIN(0, "loop"); float s = 0; for (int i = 0; i < 8; i++) s += buf[i] * buf[i]; CL_BENCH_END(0);
  CL_OUTPUT_F32("s", &s, 1);
  cl_run_tests(tests, 3);
  return 0;
}
