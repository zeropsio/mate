#!/usr/bin/env bash
# Builds the game apps/web/public/doom serves: the engine from the revisions native/doom/VERSION
# pins, the data cut from Freedoom, and the engine's whole source beside them, as its licence asks.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/../../.." && pwd)"
VENDOR_DIR="${REPO_DIR}/native/doom"
OUT_DIR="${REPO_DIR}/apps/web/public/doom"
CACHE_DIR="${DOOM_CACHE_DIR:-${HOME}/.cache/t3code/doom}"

# shellcheck source=/dev/null
source "${VENDOR_DIR}/VERSION"

die() {
  printf '[doom] error: %s\n' "$*" >&2
  exit 1
}

command -v emcc >/dev/null 2>&1 || die "emcc ${EMSCRIPTEN_VERSION} is needed (emsdk install ${EMSCRIPTEN_VERSION})"
[[ "$(emcc -dumpversion)" == "${EMSCRIPTEN_VERSION}"* ]] || die "emcc is not ${EMSCRIPTEN_VERSION}"
command -v rsvg-convert >/dev/null 2>&1 || die "rsvg-convert is needed (brew install librsvg)"
python3 -c 'import numpy, scipy, PIL' 2>/dev/null || die "python3 needs numpy, scipy and Pillow"

checkout() {
  local url="$1" revision="$2" dir="$3"
  [[ -e "${dir}/.git" ]] || git clone -q --filter=blob:none --no-checkout "${url}" "${dir}"
  git -C "${dir}" fetch -q --depth=1 origin "${revision}"
  git -C "${dir}" checkout -q --force --detach "${revision}"
}

mkdir -p "${CACHE_DIR}" "${OUT_DIR}"
checkout https://github.com/ozkl/doomgeneric.git "${DOOMGENERIC_REVISION}" "${CACHE_DIR}/doomgeneric"
checkout https://github.com/chocolate-doom/chocolate-doom.git "${CHOCOLATE_DOOM_REVISION}" "${CACHE_DIR}/chocolate-doom"

freedoom="${CACHE_DIR}/freedoom-${FREEDOOM_VERSION}"
[[ -e "${freedoom}.zip" ]] || curl -fsSL -o "${freedoom}.zip" \
  "https://github.com/freedoom/freedoom/releases/download/v${FREEDOOM_VERSION}/freedoom-${FREEDOOM_VERSION}.zip"
[[ "$(shasum -a 256 "${freedoom}.zip" | cut -d' ' -f1)" == "${FREEDOOM_SHA256}" ]] || die "Freedoom's archive is not the pinned one"

work="$(mktemp -d)"
trap 'rm -rf "${work}"' EXIT
source_dir="${work}/doom-source"
mkdir -p "${source_dir}/doomgeneric" "${source_dir}/chocolate-doom" "${source_dir}/platform"

engine=(dummy am_map doomdef doomstat dstrings d_event d_items d_iwad d_loop d_main d_mode d_net
  f_finale f_wipe g_game hu_lib hu_stuff info i_cdmus i_endoom i_joystick i_scale i_sound i_system
  i_timer memio m_argv m_bbox m_cheat m_config m_controls m_fixed m_menu m_misc m_random p_ceilng
  p_doors p_enemy p_floor p_inter p_lights p_map p_maputl p_mobj p_plats p_pspr p_saveg p_setup
  p_sight p_spec p_switch p_telept p_tick p_user r_bsp r_data r_draw r_main r_plane r_segs r_sky
  r_things sha1 sounds statdump st_lib st_stuff s_sound tables v_video wi_stuff w_checksum w_file
  w_main w_wad z_zone w_file_stdc i_input i_video doomgeneric mus2mid)
for name in "${engine[@]}"; do cp "${CACHE_DIR}/doomgeneric/doomgeneric/${name}.c" "${source_dir}/doomgeneric/"; done
cp "${CACHE_DIR}"/doomgeneric/doomgeneric/*.h "${source_dir}/doomgeneric/"
(cd "${source_dir}" && patch -s -p1 <"${VENDOR_DIR}/engine.patch")
cp "${CACHE_DIR}/doomgeneric/LICENSE" "${source_dir}/LICENSE"
for name in opl/opl.c opl/opl.h opl/opl_internal.h opl/opl_queue.c opl/opl_queue.h opl/opl_sdl.c \
  opl/opl3.c opl/opl3.h src/i_oplmusic.c src/midifile.c src/midifile.h; do
  cp "${CACHE_DIR}/chocolate-doom/${name}" "${source_dir}/chocolate-doom/"
done
cp -R "${VENDOR_DIR}/platform.c" "${VENDOR_DIR}/ai.c" "${VENDOR_DIR}/stubs" "${source_dir}/platform/"

(
  cd "${source_dir}"
  cat >build.sh <<'BUILD'
#!/usr/bin/env bash
# Builds engine.js and engine.wasm with the Emscripten version named in VERSION.
set -euo pipefail
cd "$(dirname "$0")"
flags=(-O3 -flto -std=gnu99 -w
  -Wno-error=implicit-function-declaration -Wno-error=implicit-int
  -Wno-error=incompatible-function-pointer-types -Wno-error=int-conversion
  -DFEATURE_SOUND -DCMAP256 -DDOOMGENERIC_RESX=320 -DDOOMGENERIC_RESY=200
  -DVIEW_FINENESS=2 -DDG_music_module=music_opl_module
  -include platform/stubs/chocolate.h
  -Idoomgeneric -Ichocolate-doom -Iplatform/stubs)
objects="$(mktemp -d)"
trap 'rm -rf "${objects}"' EXIT
# The view alone is drawn finer, into a buffer of its own.
for name in doomgeneric/r_*.c; do
  emcc "${flags[@]}" -DVIEW_SCALE=2 -DI_VideoBuffer=ViewBufferStart -c "${name}" -o "${objects}/$(basename "${name}").o"
done
others=()
for name in doomgeneric/*.c; do [[ "${name}" == doomgeneric/r_* ]] || others+=("${name}"); done
emcc "${flags[@]}" "${objects}"/*.o "${others[@]}" chocolate-doom/*.c platform/*.c \
  -sMODULARIZE -sEXPORT_NAME=createDoom -sENVIRONMENT=web -sINVOKE_RUN=0 --no-entry \
  -sINITIAL_MEMORY=33554432 -sALLOW_MEMORY_GROWTH -sSTACK_SIZE=1048576 \
  -sFORCE_FILESYSTEM -sEXPORTED_RUNTIME_METHODS=FS,HEAP16 \
  -sINCOMING_MODULE_JS_API=wasmBinary,print,printErr \
  -o "${1:-engine.js}"
BUILD
  chmod +x build.sh
  cp "${VENDOR_DIR}/VERSION" VERSION
  ./build.sh "${work}/engine.js"
)

mkdir "${work}/freedoom"
unzip -q "${freedoom}.zip" -d "${work}/freedoom"
data="${work}/freedoom/freedoom-${FREEDOOM_VERSION}"
python3 -I "${VENDOR_DIR}/trim-wad.py" "${data}/freedoom1.wad" "${work}/trimmed.wad"
brand="${REPO_DIR}/packages/shared/src/brand.ts"
node --input-type=module -e 'const { MATE_SHAPES } = await import(process.argv[1]);
console.log(JSON.stringify(Object.fromEntries(Object.entries(MATE_SHAPES).map(([name, shape]) => [name, shape.d]))))' \
  "${brand}" >"${work}/shapes.json"
python3 -B "${VENDOR_DIR}/dress-wad.py" "${work}/trimmed.wad" "${data}/freedoom2.wad" "${work}/freedoom.wad" "${brand}" "${work}/shapes.json"

cp "${work}/engine.js" "${work}/engine.wasm" "${OUT_DIR}/"
gzip -9 -n -c "${work}/freedoom.wad" >"${OUT_DIR}/freedoom.bin"
cp "${source_dir}/LICENSE" "${OUT_DIR}/LICENSE.txt"
cp "${data}/COPYING.txt" "${OUT_DIR}/FREEDOOM-LICENSE.txt"
cat "${data}/CREDITS.txt" "${data}/CREDITS-MUSIC.txt" >"${OUT_DIR}/FREEDOOM-CREDITS.txt"
tar -C "${work}" -cf - doom-source | gzip -9 -n >"${OUT_DIR}/engine-source.bin"
ls -l "${OUT_DIR}"
