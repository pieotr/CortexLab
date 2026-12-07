################################################################################
# Automatically-generated file. Do not edit!
# Toolchain: GNU Tools for STM32 (12.3.rel1)
################################################################################

-include ../makefile.init
RM := rm -rf
-include Core/Src/subdir.mk
-include objects.mk

BUILD_ARTIFACT_NAME := demo_fw
BUILD_ARTIFACT_EXTENSION := elf
EXECUTABLES += \
demo_fw.elf \

all: main-build

main-build: demo_fw.elf secondary-outputs

demo_fw.elf demo_fw.map: $(OBJS) $(USER_OBJS) ../STM32F407VGTX_FLASH.ld makefile objects.list $(OPTIONAL_TOOL_DEPS)
	arm-none-eabi-gcc -o "demo_fw.elf" @"objects.list" $(USER_OBJS) $(LIBS) -mcpu=cortex-m4 -T"../STM32F407VGTX_FLASH.ld" --specs=nosys.specs -Wl,-Map="demo_fw.map" -Wl,--gc-sections -static -nostartfiles --specs=nano.specs -mfpu=fpv4-sp-d16 -mfloat-abi=hard -mthumb -Wl,--start-group -lc -lm -Wl,--end-group
	@echo 'Finished building target: $@'
	@echo ' '
