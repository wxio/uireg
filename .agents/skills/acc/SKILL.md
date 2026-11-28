---
name: acc
description: >-
  Commit the staged files in uireg by the rules of AGENTS.md (Antigravity comment and commit).
  Use this whenever the prompt is "/acc", "acc", "commit", "commit it", or "commit the change".
  The skill stages nothing: it commits the index as the person left it, and leaves every modified and untracked file alone.
  The `acc` alias of the dev shell runs it as `agy -p "/acc" --mode auto --model gemini-4-hydrogen --effort low`.
---

# acc: read the index, write the subject, commit, report

This skill makes one commit from the index. `AGENTS.md`, "Git", is
the rule it follows: **one request is one commit**.

**The person decides what goes in the commit, not you.** They stage
the files; you commit what they staged. A modified file that is not
in the index stays out of the commit, and an untracked file stays
untracked. Name both in the report, so the person sees what they
left.

`acc`, from the dev shell of `flake.nix` (entered by `.envrc`), runs
the skill on its own with `gemini-4-hydrogen` as the default model:

```bash
agy -p "/acc" --mode auto --model gemini-4-hydrogen --effort low
```

**Use `git` as your only command.** Do not edit or write files, and
do not run non-git commands. Everything below is a `git` command via
`run_command`.

**Never** `git push`, `git tag`, `git merge`, `git rebase`,
`git commit --amend`, `git reset --hard`, `git checkout` of a file,
or `git clean`. This skill adds a commit. It changes no history and
touches no remote. A tag is a separate request, with its own rules in
`AGENTS.md`.

**Never `git add` a file the person did not stage**, and never
`git add -A`, `git add .`, `git add -u`, or `git commit -a`. There is
one exception, in step 4: a file that a hook rewrote, which was
already in the index.

## 1. Read the index

```sh
git status --short --branch
git diff --staged --stat
```

Then read the staged change itself, `git diff --staged`, so the
subject says what the commit does. A diff over about 400 lines: read
`git diff --staged --stat` first, then the diff of the files that
carry the substance.

`git diff --stat`, the unstaged half, is for the report alone. Do not
let it shape the subject: those lines are not in this commit.

**Nothing is staged.** Say `nothing staged to commit` and stop. Do
not make an empty commit, and do not stage a file to make one. List
the modified and untracked files, so the person can stage what they
want and run `acc` again.

## 2. Check the index for `.prompts/history/`

| class               | what it is                             | what you do       |
|---------------------|----------------------------------------|-------------------|
| the staged files    | what the person put in the index       | commit them       |
| `.prompts/history/` | the Stop hook's transcripts, each turn | see below         |
| modified, untracked | what the person left out of the index  | leave it; name it |

**`.prompts/history/` does not mix with code.** The transcripts are
generated, and `prompt-history-guard` takes them back out of the
index and refuses a commit that mixes them with anything else. So:

- The index holds transcripts **and** other files: take the
  transcripts out, `git restore --staged .prompts/history`, commit
  the rest, and say in the report that the transcripts are still a
  commit the person owes.
- The index holds transcripts **alone**: commit them as they are.
  That is the commit of their own the guard asks for.

## 3. Write the subject

Read the last twenty subjects first, and match them:

```sh
git log --oneline -20
```

The shape is `<scope>: <what changed>`, lower case, no full stop, 72
characters at most:

```
server: the feedback routes answer with no directory
scaffold: the host package arrives as a flag
```

- The scope is the package, the feature or the task, as the recent
  subjects use it. A change with no natural scope takes none.
- Write in Simplified Technical English, as `AGENTS.md` asks: active
  voice, present tense, one idea.
- A body is optional, and is two or three lines at most. Add one only
  when the subject cannot carry why the change was made.
- **This repository is published.** Name no closed-source project in
  a subject or a body, and no path above this directory.
  `AGENTS.md`, "This directory is a whole repository", is the rule;
  write "the host repository".

Every commit ends with the trailer, with the model you are:

```
Co-Authored-By: Antigravity <model> <noreply@google.com>
```

## 4. Commit

One `git` command, with `-m` for each paragraph, so no heredoc and no
editor is needed:

```sh
git commit -m "server: the card is a link with no flag" -m "Co-Authored-By: Antigravity Gemini 4 Hydrogen <noreply@google.com>"
```

**A hook may rewrite a file and fail the commit.** That is the
designed path, not an error:

- `md-table-fmt` re-aligns a Markdown table.
- `trailing-whitespace` and `end-of-file-fixer` tidy a file.

**This is the one time you run `git add`.** Stage, by path, the files
the hook rewrote **that were already in the index**, and run the same
`git commit` again. A hook that rewrote a file the person left
unstaged changes nothing for you: leave that file, and name it in the
report. Two rounds are normal. After a third failure, stop, and
report the hook's output and the files it names.

**`prompt-history-guard` refuses the commit.** A transcript is in the
index beside other files. Take it out and commit again:

```sh
git restore --staged .prompts/history
```

Say in the report that you did so, and that the transcripts are still
a commit the person owes.

**A hook is not found.** `prek` is not installed in this worktree.
Say so, and give the person the fix: `prek install`, in the dev
shell. Do not use `--no-verify`.

## 5. Report

Three lines, no more:

```sh
git log -1 --stat --format='%h %s'
git status --short
```

Say the hash and the subject, the count of files committed, and every
file still modified or untracked. The left-out files are the part the
person must see: a change that belonged in the commit is one they can
still stage and commit next, and the transcripts are a commit they
still owe.

Report the left-out files as a fact, not as a question. Do not offer
to stage them, and do not stage them in a later turn of this same
request. The next commit needs the next request.

An `/acc` turn writes no `.prompts/output/` file. `AGENTS.md` says
so: the one exception is a prompt that asks for a commit and no other
work.
