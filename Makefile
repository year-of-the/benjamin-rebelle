NODE ?= node
PYTHON ?= python3

all:
	$(PYTHON) pipeline/fetch.py
	$(NODE) pipeline/build.js
	$(NODE) pipeline/report.js

test:
	$(NODE) --test tests/*.test.js

.PHONY: all test
