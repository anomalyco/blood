# Contributing to Blood

Thanks for trying Blood and helping improve it. Blood is early pre-alpha, with no backward compatibility before 1.0, and changes quickly.

## Pull requests

We are not accepting outside pull requests. Please do not open PRs against this repository; open an issue instead using one of the issue templates.

## Filing an issue (humans and agents)

These rules apply equally to people and to automated tools or coding agents filing on someone's behalf:

1. **Search for duplicates first.** Check both open and closed [issues](https://github.com/anomalyco/blood/issues) before opening a new one. If an issue already exists, add a short comment only when you have a distinct reproduction or new version/platform data.
2. **Report the problem, version, and minimal reproduction only.** Include:
   - The output of `blood --version` (or `<tool> --version`), or the commit you built.
   - Your OS and architecture (plus `clang --version` for codegen bugs).
   - The smallest standalone program or command that reproduces the issue (start from `blood new repro` when helpful).
   - Expected behavior versus actual behavior, including the full error output or diagnostic code.
   - For feature requests, describe the user-visible problem and desired behavior.
3. **No patches, diffs, or implementation prescriptions.** Do not paste patches, diffs, suggested-fix code blocks, or step-by-step instructions on how to edit the repository. We reproduce reports independently and write clean-room fixes from scratch; pasted patches and suggested fixes are ignored.
4. **No automated bulk filing.** Do not run automated sweeps or scripts that open batches of issues. Every issue must be individually checked, reproducible on the latest release or `dev`, and worth a maintainer's review.
5. **Use the matching issue template.** Choose the compiler/language bug, CLI bug, or feature request template and keep one issue per distinct problem.

## Security vulnerabilities

Do not file security vulnerabilities as public issues. Report them privately through [GitHub Security Advisories](https://github.com/anomalyco/blood/security/advisories/new) as described in [`.github/SECURITY.md`](.github/SECURITY.md).

## License

Blood is [MIT licensed](LICENSE).
