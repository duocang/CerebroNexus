#!/bin/bash
# Compile the stand-in dialog into <folder>/powershell.exe (Windows, .NET Framework's csc).
# usage: build-standin.sh <folder>
set -e
here="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$1"
/c/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe -nologo -out:"$(cygpath -w "$1")\\powershell.exe" "$(cygpath -w "$here")\\PickStandIn.cs"
