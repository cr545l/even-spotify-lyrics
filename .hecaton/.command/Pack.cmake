cmake_minimum_required(VERSION 3.20)

# Build Spotify Lyrics and pack dist/ into even-spotify-lyrics.ehpk for Even Hub installation.
set(PACKAGE_FILE "even-spotify-lyrics.ehpk")

if(NOT DEFINED WORKTREE_PATH OR WORKTREE_PATH STREQUAL "")
    get_filename_component(WORKTREE_PATH "${CMAKE_CURRENT_LIST_DIR}/../.." ABSOLUTE)
endif()
if(NOT EXISTS "${WORKTREE_PATH}/package.json")
    message(FATAL_ERROR "Even G2 project not found: ${WORKTREE_PATH}")
endif()

if(WIN32)
    find_program(NPM_EXECUTABLE NAMES npm.cmd REQUIRED)
    set(VITE_BIN "vite.cmd")
else()
    find_program(NPM_EXECUTABLE NAMES npm REQUIRED)
    set(VITE_BIN "vite")
endif()

if(NOT EXISTS "${WORKTREE_PATH}/node_modules/.bin/${VITE_BIN}")
    message(STATUS "Installing Spotify Lyrics dependencies...")
    execute_process(
        COMMAND "${NPM_EXECUTABLE}" ci
        WORKING_DIRECTORY "${WORKTREE_PATH}"
        RESULT_VARIABLE install_result
        ENCODING UTF-8
    )
    if(NOT install_result STREQUAL "0")
        message(FATAL_ERROR "npm ci failed: ${install_result}")
    endif()
endif()

message(STATUS "Packing Spotify Lyrics...")
# npm run pack runs the build (type check + Vite) before evenhub pack, and bumps app.json's patch version.
execute_process(
    COMMAND "${NPM_EXECUTABLE}" run pack
    WORKING_DIRECTORY "${WORKTREE_PATH}"
    RESULT_VARIABLE pack_result
    ENCODING UTF-8
)
if(NOT pack_result STREQUAL "0")
    message(FATAL_ERROR "Pack failed: ${pack_result}")
endif()
if(NOT EXISTS "${WORKTREE_PATH}/${PACKAGE_FILE}")
    message(FATAL_ERROR "Package not found: ${WORKTREE_PATH}/${PACKAGE_FILE}")
endif()
message(STATUS "Package ready: ${WORKTREE_PATH}/${PACKAGE_FILE}")
