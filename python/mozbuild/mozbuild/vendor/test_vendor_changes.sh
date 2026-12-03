#!/bin/bash

if [[ ! -f "CLOBBER" ]]; then
	echo "Script should be run from mozilla-central root"
	exit 1
fi

echo "THIS SCRIPT WILL REVERT AND PURGE UNCOMMIT LOCAL CHANGES"
echo "TYPE ok TO CONTINUE"
read CONFIRMATION
if [[ $CONFIRMATION != "ok" ]]; then
	echo "Did not get 'ok', exiting"
	exit 0
fi

ALL_MOZ_YAML_FILES=$(find . -name moz.yaml)

for f in $ALL_MOZ_YAML_FILES; do
	IFS='' read -r -d '' INPUT <<"EOF"
import sys
import yaml
with open(sys.argv[1]) as yaml_in:
	o = yaml.safe_load(yaml_in)
for t in o.get("updatebot", {}).get("tasks", ()):
	if t["type"] == "vendoring" and t.get("enabled", True):
		print(sys.argv[1])
		break
EOF

	FILE=$(python3 -c "$INPUT" $f)
	
	if [[ ! -z $FILE ]]; then
		UPDATEBOT_YAML_FILES+=("$FILE")
	fi
done


for FILE in "${UPDATEBOT_YAML_FILES[@]}"; do
	REVISION=$(yq eval ".origin.revision" $FILE)
	STAGES=$(yq eval ".vendoring.stages | length" $FILE)

	echo "$FILE - $REVISION"
	# A library with one stage, or none, needs no --stage
	if [[ $STAGES -gt 1 ]]; then
		FIRST_STAGE="--stage 1"
	else
		FIRST_STAGE=""
	fi
	./mach vendor $FILE --force --revision $REVISION $FIRST_STAGE
	if [[ $? == 1 ]]; then
		exit 1
	fi
	for ((STAGE = 2; STAGE <= STAGES; STAGE++)); do
		./mach vendor $FILE --stage $STAGE
		if [[ $? == 1 ]]; then
			exit 1
		fi
	done
	hg revert .
	hg purge
done
