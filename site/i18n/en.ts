import { TOKEN_HELP } from '../../src/snippets/index';

/**
 * The selector page's English text: the source of truth for every language. A `{name}`
 * placeholder is filled in by `t()` (text) or `nodes()` (text and elements). In index.html a
 * placeholder is the element child with `data-slot="name"`, and the element's English text is
 * the page's text before the script runs: test/site-i18n.test.ts keeps the two the same.
 *
 * Stay in English in every language: the workflow YAML, the README snippet, file names,
 * `STATS_TOKEN`, card and theme names, and GitHub's own button names (as slots).
 */
export const en = {
  'lang.aria': 'Language',

  lede: 'Stats cards for your GitHub profile README. A workflow in your profile repo rebuilds them daily and commits the SVG files, so there is nothing to host. Start with your GitHub username, pick a look, then follow the four steps.',

  // Username box
  'start.here': 'Start here',
  'start.done': 'Done',
  'username.label': 'Your GitHub username',
  'signIn.button': 'Sign in with GitHub',
  'signIn.or': 'or type it',
  'auth.cancelled': 'Sign-in cancelled. Type your username instead.',
  'auth.failed': 'Sign-in didn’t work. Type your username, or try signing in again.',
  'auth.unavailable': 'Sign-in isn’t available right now. Type your username instead.',
  'user.noUser': 'Enter your username to get direct links',
  'user.empty': 'Enter your username to get direct links.',
  'user.noRepo': 'Turns on once your profile repository is found',
  'user.waiting': 'Looking up when you stop typing…',
  'user.invalid': 'That isn’t a valid GitHub username. Enter your username to get direct links.',
  'user.lookingUp': 'Looking up {repo}…',
  'user.found': 'Found {repo} (branch {branch}). The links below go straight into it.',
  'user.missing': 'No repository named {repo} yet. {create} (public, named exactly like your username), then {retry}.',
  'user.trouble': 'Couldn’t look up {repo}: {trouble} The links assume the branch {main}. {retry}',
  'repo.create': 'Create it',
  'repo.yours': 'your profile repository',
  'retry.inline': 'look again',
  'retry.button': 'Look again',
  'trouble.rateLimited': 'GitHub’s hourly limit was reached; try again later.',
  'trouble.network': 'Couldn’t reach GitHub. Check your connection and try again.',
  'trouble.http': 'GitHub answered HTTP {status}. Try again later.',

  // Controls
  'controls.theme': 'Theme',
  'controls.cards': 'Cards',
  'controls.lastCard': 'At least one card stays selected',
  'controls.stats': 'Stats',
  'controls.statsNote': 'Tick what to show; drag or use the arrows to reorder.',
  'controls.lastStat': 'At least one stat stays selected',
  'controls.statsCap': 'This theme shows up to {max} stats',
  'controls.moveUp': 'Move up',
  'controls.moveDown': 'Move down',
  'stat.stars': 'Stars',
  'stat.forks': 'Forks',
  'stat.allTime': 'All-time contributions',
  'stat.pastYear': 'Contributions (past year)',
  'stat.repos': 'Repositories',
  'stat.followers': 'Followers',
  'stat.commits': 'Commits (past year)',
  'stat.pullRequests': 'Pull requests (past year)',
  'stat.issues': 'Issues (past year)',
  'stat.reviews': 'Reviews (past year)',
  'stat.private': 'Private contributions',
  'stat.joined': 'On GitHub since',
  'controls.data': 'Data',
  'controls.includePrivate': 'Include private work',
  'controls.includeForks': 'Include forks',
  'controls.authoredLanguages': 'Count languages from code I wrote (incl. orgs)',
  'controls.authoredNote':
    'Weights languages by lines you added in your repos, your organizations and your pull requests. For organizations with SAML SSO, authorize the token for them.',
  'controls.excludeRepos': 'Exclude repos',
  'controls.excludeLangs': 'Exclude languages',
  'controls.listNote': 'Comma-separated.',
  'controls.ping': 'Usage ping',
  'controls.pingNote':
    'Sends a hash of your repo ID (pseudonymous, not anonymous), the version and the theme, once per run. Turn off to send nothing.',

  // Preview
  'preview.title': 'Preview',
  'preview.modeAria': 'Preview mode',
  'preview.light': 'Light',
  'preview.dark': 'Dark',
  'preview.sample': 'Sample data',
  'preview.visitor': 'Public data for {user}',
  'preview.authoredNote': 'The preview shows languages of your own public repos; the Action counts the code you wrote.',
  'preview.publicOnly': "Private repositories can't be seen here, so your card may show more.",

  'linksHint.text':
    '{link} comes first: the links in these steps go straight into your profile repository, so they turn on once it’s found.',
  'linksHint.link': 'Your GitHub username',

  // Buttons shared by the steps
  'copy.button': 'Copy',
  'copy.copied': 'Copied',
  'copy.selected': 'Selected',
  'copy.failed': 'Copy failed',

  // Step 1
  'step1.title': 'Create a token and save it as a secret',
  'step1.help': TOKEN_HELP,
  'step1a.text': '{title} {link}; the scopes it needs are already ticked: {readUser}{repoScope}. Click {generate} and copy the token.',
  'step1a.title': 'Create the token.',
  'step1a.link': 'Open GitHub’s new token page',
  'step1a.repoScope': ', {repo}',
  'step1a.tip':
    'Tip: set {expiration} to {noExpiration}. If the token expires, the cards are kept but marked stale until you add a new one.',
  'step1b.optional': 'optional',
  'step1b.text':
    '{optional} {only}, for example your employer. On {tokens}, open {configureSso} next to the token and {authorize} the organization. Otherwise that organization’s private contributions aren’t counted as yours.',
  'step1b.only': 'Only if you belong to an organization that uses SAML SSO',
  'step1b.docs': 'GitHub Docs: {link}',
  'step1b.docsLink': 'Authorizing a personal access token for use with single sign-on',
  'step1b.docsHref':
    'https://docs.github.com/en/enterprise-cloud@latest/authentication/authenticating-with-single-sign-on/authorizing-a-personal-access-token-for-use-with-single-sign-on',
  'step1c.text': '{title} {link} in your profile repository and fill in:',
  'step1c.title': 'Add the secret.',
  'step1c.link': 'Open New repository secret',
  'step1c.name': 'Name',
  'step1c.value': 'Value',
  'step1c.copyName': 'Copy name',
  'step1c.copyNameAria': 'Copy the secret name STATS_TOKEN',
  'step1c.valueText': 'the token from {step}',

  // Settings loaded from the workflow file
  'loaded.fromWorkflow': 'Loaded your settings from {file} (version {version}).',
  'loaded.whatsNew': 'What’s new ({count})',
  'loaded.skipped': 'Left as they were (not understood): {items}.',
  'loaded.offer': '{user} already has a workflow.',
  'loaded.load': 'Load my current settings',

  // What's new: the tour over what changed since the version that wrote the workflow
  'tour.aria': 'What’s new',
  'tour.newIn': 'New in {version}',
  'tour.count': '{step} of {total}',
  'tour.skip': 'Skip tour',
  'tour.back': 'Back',
  'tour.next': 'Next',
  'tour.done': 'Got it',
  'tour.finishLabel': 'Your turn',
  'tour.finishTitle': 'That’s everything new',
  'tour.finishBody': 'Your other settings were kept from your workflow. Update it to keep these choices.',
  'tour.alsoNew': 'Also new:',
  'tour.newBadge': 'New',
  'whatsNew.stats.title': 'Pick your stats',
  'whatsNew.stats.body': 'Choose which numbers your card shows and in what order. Before, every card showed the same fixed set.',
  'whatsNew.stats.try': 'Try it: tick “Reviews”.',
  'whatsNew.preview.title': 'Live preview',
  'whatsNew.preview.body':
    'The card here is drawn from real numbers with the same code your workflow runs, so what you see is what you get.',
  'whatsNew.preview.try': 'Try it: change a stat and watch the card.',
  'whatsNew.authored.title': 'Languages from code you wrote',
  'whatsNew.authored.body':
    'Your Languages card can count the lines you added, including in organizations and pull requests, instead of bytes in repos you own. Off for you, because your workflow didn’t ask for it.',
  'whatsNew.authored.try': 'Try it: switch it on and watch the bar.',
  'whatsNew.remembered.title': 'Your settings now load from your workflow',

  // Step 2
  'step2.title': 'Add the workflow',
  'step2.add': 'Add workflow to {repo}',
  'step2.update': 'Update workflow',
  'step2.copyAria': 'Copy the workflow',
  'step2.checking': 'Checking whether {repo} already has the workflow…',
  'step2.checkingTitle': 'Checking whether the workflow already exists',
  'step2.missing':
    'The button opens GitHub’s new-file page with the workflow filled in: click {commit}. Or save it yourself as {path}.',
  'step2.different':
    '{repo} already has a different workflow. GitHub can’t fill in an edit: copy the new workflow ({copy}), open {update}, select all in the editor, paste, then {commit}.',
  'step2.outdated':
    'Your workflow was set up with version {version}. Your settings stay as they are. Update it once so it records that you’ve seen what’s new: copy the new workflow ({copy}), open {update}, select all in the editor, paste, then {commit}.',
  'step2.same': '✓ Your workflow is already up to date.',
  'step2.view': 'View it',
  'step2.trouble':
    'Couldn’t check whether the workflow already exists: {trouble} If it does, {update} instead (copy, select all in the editor, paste, commit). {retry}',
  'step2.updateIt': 'update it',
  'step2.customized':
    'Your workflow also has edits this page doesn’t make, such as a different schedule or extra steps. Update replaces the whole file, so add them back after pasting.',
  'step2.oldCards': 'Cards from a previous theme stay in {dir}; delete them if you like.',

  // Step 3
  'step3.title': 'Run it and check',
  'step3.text': '{link}: click {run} there, and wait about a minute. Then check the setup.',
  'step3.link': 'Run the workflow',
  'step3.note':
    'The secret itself can’t be checked: GitHub only shows secrets to a logged-in admin, so the check looks at the workflow run instead.',
  'check.button': 'Check setup',
  'check.busy': 'Checking…',
  'check.at': 'Checked {time}',
  'check.step': 'step {step}',
  'check.openRun': 'Open the run',
  'check.repoMissing': 'No repository named {repo} yet. {create} first.',
  'check.noWorkflow': 'Workflow file not found. Do step 2.',
  'check.notRun': 'Not run yet: click {run}.',
  'check.running': 'Running… check again in a minute. {run}',
  'check.secretMissing': 'The run failed: the token secret is missing. Add the {secret} secret ({step}), then run again.',
  'check.tokenRejected':
    'The run failed: GitHub rejected the token. It is invalid or expired, or is missing scopes. Create a new one ({step1a}), save it as {secret} ({step1c}), then run again.',
  'check.failed': 'The run failed.',
  'check.failedWhy': 'The run failed:',
  'check.ended': 'The run ended as “{conclusion}”.',
  'check.noSnapshot': 'The run succeeded, but {file} isn’t in the repository.',
  'check.noSnapshotRun': 'Open the run to see what it did: {run}',
  'check.ready': 'Cards are ready. Paste the README markup (step 4).',
  'check.readyStale': 'Cards are ready, but marked stale: the last run couldn’t fetch fresh data.',
  'check.previewAlt': 'Your card, as committed',

  // Step 4
  'step4.title': 'Paste into {file}',
  'step4.formatAria': 'README format',
  'step4.copyAria': 'Copy the README markup',
  'step4.text':
    'Once the check says the cards are ready, so the images exist: {link}, paste the markup and commit. GitHub can’t fill in an edit, so copy the markup first.',
  'step4.link': 'Edit {file}',
  'step4.replace': 'Changing the theme or cards also changes the file names: replace the README markup too.',
  'step4.deprecated':
    'GitHub has deprecated the {light} / {dark} fragments in favor of {picture}. They still work, but may stop.',

  footer: 'The preview renders with the same code the Action runs.',
} as const;
