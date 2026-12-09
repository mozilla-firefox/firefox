# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Standalone build of the clang plugin against an installed LLVM/Clang:
#   cmake -G Ninja -S build/clang-plugin -B <builddir> -DLLVM_DIR=<clang>/lib/cmake/llvm \
#     -DCMAKE_C_COMPILER=<clang>/bin/clang -DCMAKE_CXX_COMPILER=<clang>/bin/clang++
#   ninja -C <builddir>

cmake_minimum_required(VERSION 3.20)
# C is only enabled because HandleLLVMOptions checks C compiler flags.
project(clang-plugin LANGUAGES C CXX)

if(WIN32)
  # LLVM's CMake package makes clang depend on the DIA SDK when clang was built
  # with it. The plugin gets LLVM from clang.exe and doesn't need it.
  add_library(DIASDK::Diaguids INTERFACE IMPORTED)
endif()

find_package(LLVM REQUIRED CONFIG)
find_package(Clang REQUIRED CONFIG HINTS "${LLVM_DIR}/../clang")
message(STATUS "Using LLVM ${LLVM_PACKAGE_VERSION} from ${LLVM_DIR}")

list(APPEND CMAKE_MODULE_PATH "${LLVM_CMAKE_DIR}" "${CLANG_CMAKE_DIR}")
include(AddLLVM)
include(AddClang)
include(HandleLLVMOptions)

find_package(Python3 REQUIRED COMPONENTS Interpreter)

option(MOZ_TARGET_IS_WINDOWS "Enable the checks for code targeting Windows" ${WIN32})
option(ENABLE_CLANG_PLUGIN_ALPHA "Enable the alpha checks" OFF)
option(ENABLE_MOZSEARCH_PLUGIN "Enable the mozsearch indexer" OFF)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(TOPSRCDIR "${CMAKE_CURRENT_SOURCE_DIR}/../..")

set(PLUGIN_SOURCES
  ArithmeticArgChecker.cpp
  AssertAssignmentChecker.cpp
  CanRunScriptChecker.cpp
  CustomAttributes.cpp
  CustomTypeAnnotation.cpp
  DanglingOnTemporaryChecker.cpp
  DefaultEqualChecker.cpp
  DiagnosticsMatcher.cpp
  EmptyBasesChecker.cpp
  EnumSerializerChecker.cpp
  ExplicitImplicitChecker.cpp
  ExplicitOperatorBoolChecker.cpp
  FinalCycleCollectingIsupportsChecker.cpp
  FopenUsageChecker.cpp
  GlobalVariableInitializationChecker.cpp
  IncorrectStdForwardUsageChecker.cpp
  IntToEnumCastChecker.cpp
  JSHandleRootedTypedefChecker.cpp
  KnownLiveChecker.cpp
  KungFuDeathGripChecker.cpp
  LoadLibraryUsageChecker.cpp
  MozCheckAction.cpp
  MustOverrideChecker.cpp
  MustReturnFromCallerChecker.cpp
  NaNExprChecker.cpp
  NeedsNoVTableTypeChecker.cpp
  NoAddRefReleaseOnReturnChecker.cpp
  NoAutoTypeChecker.cpp
  NoDuplicateRefCntMemberChecker.cpp
  NoExplicitMoveConstructorChecker.cpp
  NoNewThreadsChecker.cpp
  NonMemMovableMemberChecker.cpp
  NonMemMovableTemplateArgChecker.cpp
  NonParamInsideFunctionDeclChecker.cpp
  NonTerminatedStringChecker.cpp
  NonTrivialTypeInFfiChecker.cpp
  NoPrincipalGetURI.cpp
  NoUsingNamespaceMozillaJavaChecker.cpp
  OverrideBaseCallChecker.cpp
  OverrideBaseCallUsageChecker.cpp
  ParamTraitsEnumChecker.cpp
  RefCountedCopyConstructorChecker.cpp
  RefCountedInsideLambdaChecker.cpp
  RefCountedThisInsideConstructorChecker.cpp
  Registration.cpp
  ScopeChecker.cpp
  SprintfLiteralChecker.cpp
  SupportsWeakPtrCycleCollectionChecker.cpp
  TrivialCtorDtorChecker.cpp
  TrivialDtorChecker.cpp
  VariableUsageHelpers.cpp
)
# MozillaTidyModule.cpp is only used for clang-tidy, and LLVM's build checks
# that every source file in the directory is used.
set(LLVM_OPTIONAL_SOURCES MozillaTidyModule.cpp)

include(external/sources.cmake)

if(ENABLE_CLANG_PLUGIN_ALPHA)
  list(APPEND PLUGIN_SOURCES
    alpha/NonStdMoveChecker.cpp
    alpha/TempRefPtrChecker.cpp
  )
endif()

if(ENABLE_MOZSEARCH_PLUGIN)
  list(APPEND PLUGIN_SOURCES
    mozsearch-plugin/BindingOperations.cpp
    mozsearch-plugin/FileOperations.cpp
    mozsearch-plugin/MozsearchIndexer.cpp
    mozsearch-plugin/StringOperations.cpp
  )
  # clang 20 and newer provide HeuristicResolver themselves.
  if(LLVM_VERSION_MAJOR LESS 20)
    list(APPEND PLUGIN_SOURCES mozsearch-plugin/from-clangd/HeuristicResolver.cpp)
  endif()
endif()

add_custom_command(
  OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/ThirdPartyPaths.cpp"
  COMMAND Python3::Interpreter
    "${CMAKE_CURRENT_SOURCE_DIR}/ThirdPartyPaths.py"
    "${CMAKE_CURRENT_BINARY_DIR}/ThirdPartyPaths.cpp"
    "${TOPSRCDIR}/tools/rewriting/ThirdPartyPaths.txt"
    "${TOPSRCDIR}/tools/rewriting/Generated.txt"
  DEPENDS
    "${CMAKE_CURRENT_SOURCE_DIR}/ThirdPartyPaths.py"
    "${TOPSRCDIR}/tools/rewriting/ThirdPartyPaths.txt"
    "${TOPSRCDIR}/tools/rewriting/Generated.txt"
  VERBATIM
)

add_custom_command(
  OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/ThreadAllows.h"
  COMMAND Python3::Interpreter
    "${CMAKE_CURRENT_SOURCE_DIR}/ThreadAllows.py"
    "${CMAKE_CURRENT_BINARY_DIR}/ThreadAllows.h"
    "${CMAKE_CURRENT_SOURCE_DIR}/ThreadAllows.txt"
    "${CMAKE_CURRENT_SOURCE_DIR}/ThreadFileAllows.txt"
  DEPENDS
    "${CMAKE_CURRENT_SOURCE_DIR}/ThreadAllows.py"
    "${CMAKE_CURRENT_SOURCE_DIR}/ThreadAllows.txt"
    "${CMAKE_CURRENT_SOURCE_DIR}/ThreadFileAllows.txt"
  VERBATIM
)

if(WIN32 AND TARGET clang)
  # On Windows, the plugin links to clang.exe's import library, which the clang
  # toolchain ships but its CMake package doesn't declare.
  set_target_properties(clang PROPERTIES IMPORTED_IMPLIB "${LLVM_LIBRARY_DIR}/clang.lib")
endif()

add_llvm_library(clang-plugin MODULE
  ${PLUGIN_SOURCES}
  "${CMAKE_CURRENT_BINARY_DIR}/ThirdPartyPaths.cpp"
  "${CMAKE_CURRENT_BINARY_DIR}/ThreadAllows.h"
  PLUGIN_TOOL clang
)

# Keep the file name configure expects from the in-tree build
# (libclang-plugin.so, libclang-plugin.dylib, clang-plugin.dll).
set_target_properties(clang-plugin PROPERTIES PREFIX "${CMAKE_SHARED_LIBRARY_PREFIX}")

target_include_directories(clang-plugin PRIVATE
  "${CMAKE_CURRENT_SOURCE_DIR}"
  "${CMAKE_CURRENT_BINARY_DIR}"
)
target_include_directories(clang-plugin SYSTEM PRIVATE
  ${LLVM_INCLUDE_DIRS}
  ${CLANG_INCLUDE_DIRS}
)
target_compile_definitions(clang-plugin PRIVATE
  $<$<BOOL:${MOZ_TARGET_IS_WINDOWS}>:TARGET_IS_WINDOWS>
  $<$<BOOL:${ENABLE_CLANG_PLUGIN_ALPHA}>:MOZ_CLANG_PLUGIN_ALPHA=1>
  $<$<BOOL:${ENABLE_MOZSEARCH_PLUGIN}>:ENABLE_MOZSEARCH_PLUGIN>
)

if(WIN32)
  # clang.exe exports the clang and LLVM symbols, except those of the AST
  # matchers, so only that library is linked, without its dependencies.
  target_link_libraries(clang-plugin PRIVATE "${LLVM_LIBRARY_DIR}/clangASTMatchers.lib")
else()
  clang_target_link_libraries(clang-plugin PRIVATE clangASTMatchers)
endif()

if(APPLE)
  # Resolve clang symbols from the clang binary that loads the plugin.
  target_link_options(clang-plugin PRIVATE
    "LINKER:-flat_namespace"
    "LINKER:-undefined,suppress"
  )
endif()

if(MSVC)
  target_compile_definitions(clang-plugin PRIVATE LLVM_FORCE_USE_OLD_TOOLCHAIN)
  if(LLVM_VERSION_MAJOR GREATER_EQUAL 20)
    target_compile_options(clang-plugin PRIVATE "/Zc:dllexportInlines-")
  endif()
  # Deterministic output, as with the in-tree build.
  target_link_options(clang-plugin PRIVATE "/Brepro")
endif()

install(TARGETS clang-plugin LIBRARY DESTINATION lib RUNTIME DESTINATION lib)
