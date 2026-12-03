#! /bin/bash
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

########################################################################
#
# similar to all.sh this file runs drives gtests.
#
# needs to work on all Unix and Windows platforms
#
# special strings
# ---------------
#   FIXME ... known problems, search for this string
#   NOTE .... unexpected behavior
#
########################################################################

############################## gtest_init ##############################
# local shell function to initialize this script
########################################################################
gtest_init()
{
  cd "$(dirname "$1")"
  pwd
  SOURCE_DIR="$PWD"/../..

  if [ -z "${INIT_SOURCED}" -o "${INIT_SOURCED}" != "TRUE" ]; then
      cd ../common
      . ./init.sh
  fi

  SCRIPTNAME=gtests.sh
  . "${QADIR}"/common/certsetup.sh

  if [ -z "${CLEANUP}" ] ; then   # if nobody else is responsible for
    CLEANUP="${SCRIPTNAME}"       # cleaning this script will do it
  fi

  mkdir -p "${GTESTDIR}"
  cd "${GTESTDIR}"
}

# Create the cert DB for one gtest binary, unless it already exists.
gtest_db_setup()
{
  local i="$1" DIR="$2"
  if [ ! -d "$DIR" ]; then
    "${QADIR}/gtests/gtest_db.sh" "$DIR" "${BINDIR}/certutil" "${R_NOISE_FILE}"
    html_msg $? 0 "create gtest certificates for $i"
    # smime_gtest decodes an AuthEnvelopedData blob (RFC 5083) encrypted to
    # Fran; import that identity into this suite's DB only, so sibling suites'
    # cert-count expectations are unaffected.
    if [ "$i" = "smime_gtest" ]; then
      "${BINDIR}/pk12util" -d "$DIR" -i "${QADIR}/smime/interop-openssl/Fran.p12" -W nss -K "" >/dev/null
      html_msg $? 0 "import Fran's identity for $i"
    fi
  fi
}

# Run one shard of one gtest binary. Each shard works on its own copy of the
# suite's DB so that shards never contend for the same database files.
gtest_run_shard()
{
  local i="$1" shard="$2" nshards="$3"
  local DIR="${GTESTDIR}/$i" db="${GTESTDIR}/$i"
  if [ "$nshards" != 1 ]; then
    db="${DIR}/shard.${shard}"
    rm -rf "$db" && mkdir "$db" && cp "$DIR"/*.db "$db"/ || return 1
    [ ! -f "$DIR/pkcs11.txt" ] || cp "$DIR/pkcs11.txt" "$db"/ || return 1
  fi
  # NSS CI sets a lower max for PBE iterations, otherwise cert.sh
  # is very slow. Unset this maxiumum for softoken_gtest, as it
  # needs to check the default value.
  if [ "$i" = "softoken_gtest" ]; then
    unset NSS_MAX_MP_PBE_ITERATION_COUNT
  fi
  # Each shard gets its own working directory too, since tests create
  # scratch directories relative to it.
  cd "$db"
  GTEST_SHARD_INDEX="$shard" GTEST_TOTAL_SHARDS="$nshards" \
    DYLD_LIBRARY_PATH="${DIST}/${OBJDIR}/lib" \
    "${BINDIR}/$i" -s "${SOURCE_DIR}/gtests/$i" -d "$db" -w \
                   --gtest_output=xml:"${DIR}/report.xml.${shard}" \
                   --gtest_filter="${GTESTFILTER:-*}"
}
export -f gtest_run_shard

########################## gtest_start #############################
# Local function to actually start the test
####################################################################
gtest_start()
{
  echo "gtests: ${GTESTS}"
  local nshards=1
  if [ -n "$GTESTFILTER" ]; then
    echo "DEBUG: Not parallelizing gtests because \$GTESTFILTER is set"
  elif type parallel 2>/dev/null; then
    nshards=$(parallel --number-of-cores || echo 1)
  fi
  echo "DEBUG: each gtest binary will be divided into $nshards chunk(s)"

  html_head "gtest setup"
  local present="" i
  for i in ${GTESTS}; do
    if [ ! -f "${BINDIR}/$i" ]; then
      html_unknown "Skipping $i (not built)"
      continue
    fi
    present="$present $i"
    DIR="${GTESTDIR}/$i"
    gtest_db_setup "$i" "$DIR"
    rm -f "$DIR"/report.xml.*
  done

  export BINDIR SOURCE_DIR GTESTDIR GTESTFILTER DIST OBJDIR
  local joblog="${GTESTDIR}/parallel.joblog"
  # A space-separated list rather than an associative array: macOS runs this
  # under bash 3.2.
  local failed=" "
  if [ "$nshards" = 1 ]; then
    for i in $present; do
      echo "executing $i"
      ( gtest_run_shard "$i" 0 1 ) || failed="$failed$i "
    done
  else
    local jobs=$(for i in $present; do for ((s=0; s<nshards; s++)); do echo "$i $s"; done; done)
    rm -f "$joblog"
    PARALLEL_SHELL=bash parallel -j"$nshards" --colsep ' ' --line-buffer \
      --no-run-if-empty --joblog "$joblog" \
      gtest_run_shard {1} {2} "$nshards" <<< "$jobs"
    # A binary passes only if every one of its shards is in the joblog with
    # a zero exit status and no signal. Fields: 7=Exitval 8=Signal 9=Command.
    local passed
    for i in $present; do
      passed=$(awk -F'\t' -v bin="$i" '
        NR > 1 { split($9, cmd, " ");
                 if (cmd[2] == bin && $7 == 0 && $8 == 0) n++ }
        END { print n + 0 }' "$joblog" 2>/dev/null)
      [ "${passed:-0}" = "$nshards" ] || failed="$failed$i "
    done
  fi

  # Every binary has finished by now, so claim any new core file here and
  # report it against the binary whose directory holds it.
  local newcores=0 rv
  detect_core force || newcores=1
  for i in $present; do
    DIR="${GTESTDIR}/$i"
    html_head "$i"
    case "$failed" in *" $i "*) rv=1 ;; *) rv=0 ;; esac
    if [ "$newcores" = 1 ] && [ -n "$(find "$DIR" -type f -name '*core*')" ]; then
      html_report_core "$i run successfully"
    else
      html_msg $rv 0 "$i run successfully"
    fi
    echo "processing the parsed report for $i"
    gtest_parse_report "$DIR"/report.xml.*
  done
}

gtest_cleanup()
{
  html "</TABLE><BR>"
  . "${QADIR}"/common/cleanup.sh
}

################## main #################################################
GTESTS="${GTESTS:-base_gtest certhigh_gtest certdb_gtest der_gtest pk11_gtest util_gtest freebl_gtest softoken_gtest softoken_static_gtest sysinit_gtest smime_gtest mozpkix_gtest cryptohi_gtest}"
gtest_init "$0"
gtest_start
gtest_cleanup
