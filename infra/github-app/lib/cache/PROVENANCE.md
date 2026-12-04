# Vendored: `cache_service.py`

`cache_service.py` is `python/detpy/cache_service.py` from `Mircoguidetti/fenvix-engine-cli` at commit
`05284baae2855bc6d3810f7ecc9383ce61486dfb` (`claude/exam-machine`, block D's engine pin of 2026-12-04; earlier at
`f67be4a31f1a9cf4d4e048ab8b5ec2d58b8e0055`, the `claude/release-1` merge of `claude/node-runner`, and first vendored from
`a20b93d7f840b23f71c73c03efdaee3d6a233252` on `claude/shared-cache`: the same bytes at all three), byte for byte (standard
library only).
SHA-256 `2b93cd9aac59ba160bc28ae0e9c4b725b0abd29ec6784e5ed910f479eeea33a8` (checked by `test/cache.test.ts`). To update:
copy the file from the new commit, change the commit and the SHA-256 here and in the test, and bump `engineCliCommit`
in `cdk.json` to the same commit (the runners' client and this service go together).
