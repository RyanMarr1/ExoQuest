#!/usr/bin/env bash
echo "========================================================"
echo "              Launching ExoQuest Web Portal             "
echo "========================================================"
echo ""

if [ -f "/usr/bin/python3" ]; then
    python3 app.py
else
    python app.py
fi
