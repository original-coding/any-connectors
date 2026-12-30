const RELEASE_TAG = /^release-v(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)$/;

export function releaseTagsForCommit(tags) {
  return tags.filter((tag) => RELEASE_TAG.test(tag));
}

export function assertReleaseVersion(version, tags) {
  const mismatched = releaseTagsForCommit(tags).filter((tag) => tag !== `release-v${version}`);
  if (mismatched.length) {
    throw new Error(`当前提交的发布 tag（${mismatched.join("、")}）与 package.json version（${version}）不一致；请修正 tag 或提升版本后重试。`);
  }
}
