# The statistics pages start long computations in worker processes (ST-16). The
# tests of the pages run them in the test's own process, so that what they check
# does not depend on a second R process; the tests of the workers themselves
# (test-v2-module-task.R) set the options back.
options(cerebro.viewer_task_workers = 0L)
