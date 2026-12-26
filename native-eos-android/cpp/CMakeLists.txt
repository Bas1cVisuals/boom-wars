cmake_minimum_required(VERSION 3.22.1)
project(boomwars_eos LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(EOS_INCLUDE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/eos-include")
set(EOS_UNPACKED_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../../../build/unpacked/eossdk-StaticSTDC-release/jni/${ANDROID_ABI}")

add_library(boomwars-eos SHARED eos_bridge.cpp)

target_include_directories(boomwars-eos PRIVATE "${EOS_INCLUDE_DIR}")

find_library(LOG_LIB log)

if(EXISTS "${EOS_UNPACKED_DIR}/libEOSSDK.so")
  add_library(EOSSDK SHARED IMPORTED)
  set_target_properties(EOSSDK PROPERTIES IMPORTED_LOCATION "${EOS_UNPACKED_DIR}/libEOSSDK.so")
  target_link_libraries(boomwars-eos EOSSDK ${LOG_LIB})
else()
  message(FATAL_ERROR "libEOSSDK.so missing at ${EOS_UNPACKED_DIR} — run extract_eos_sdk.ps1 and Gradle unpackEosAar task first.")
endif()
