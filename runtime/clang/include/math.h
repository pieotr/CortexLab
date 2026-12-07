/* CortexLab — minimalny math.h dla buildów clang bez newlib */
#ifndef CL_MIN_MATH_H
#define CL_MIN_MATH_H
#define M_PI 3.14159265358979323846
#define M_PI_F 3.14159265358979f
#define INFINITY (__builtin_inff())
#define NAN (__builtin_nanf(""))
float sqrtf(float); double sqrt(double); float fabsf(float); double fabs(double);
float sinf(float); float cosf(float);
#endif
