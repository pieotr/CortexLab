# Mały projekt testowy dla zakładki "Projekt" (arm-none-eabi-gcc).
# Zbuduj: cmake -S . -B build/Debug -G Ninja -DCMAKE_TOOLCHAIN_FILE=cmake/gcc-arm-none-eabi.cmake && cmake --build build/Debug
cmake_minimum_required(VERSION 3.20)
project(demo_fw C ASM)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)
set(CMAKE_EXECUTABLE_SUFFIX .elf)
add_executable(demo_fw Core/Src/main.c Core/Src/dsp.c Core/Src/hal_fake.c Core/Src/startup.c)
target_include_directories(demo_fw PRIVATE Core/Inc)
target_compile_definitions(demo_fw PRIVATE STM32F407xx USE_HAL_DRIVER)
target_compile_options(demo_fw PRIVATE -mcpu=cortex-m4 -mthumb -mfpu=fpv4-sp-d16 -mfloat-abi=hard -Og -g3 -Wall -ffunction-sections -fdata-sections)
target_link_options(demo_fw PRIVATE -mcpu=cortex-m4 -mthumb -mfpu=fpv4-sp-d16 -mfloat-abi=hard -nostartfiles --specs=nano.specs --specs=nosys.specs -T${CMAKE_CURRENT_SOURCE_DIR}/STM32F407VGTX_FLASH.ld -Wl,--gc-sections -Wl,-Map=demo_fw.map)
