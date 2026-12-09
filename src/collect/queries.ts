/**
 * GraphQL queries, all on `viewer`. "Past year" is the calendar with no `from`/`to`:
 * GitHub's rolling window, the same as its own "N contributions in the last year".
 */

export const USER_QUERY = `query {
  viewer {
    id
    login
    name
    createdAt
    followers { totalCount }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      totalPullRequestReviewContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { contributionCount } }
      }
      contributionYears
    }
  }
}`;

/**
 * Owned repos, 100 per page. `$isFork` and `$privacy` are left out of the variables when
 * they don't apply, which GraphQL treats as an omitted argument: `isFork: true` would
 * return only forks. Created-at order keeps paging stable and ties in the top list fixed.
 */
export const REPOS_QUERY = `query($after: String, $isFork: Boolean, $privacy: RepositoryPrivacy) {
  viewer {
    repositories(
      first: 100
      after: $after
      ownerAffiliations: [OWNER]
      isFork: $isFork
      privacy: $privacy
      orderBy: { field: CREATED_AT, direction: ASC }
    ) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        name
        owner { login }
        isFork
        isPrivate
        stargazerCount
        forkCount
        primaryLanguage { name }
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

/** One contribution year; `from`/`to` are `Y-01-01T00:00:00Z` and `Y-12-31T23:59:59Z`. */
export const YEAR_QUERY = `query($from: DateTime!, $to: DateTime!) {
  viewer {
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar { totalContributions }
      restrictedContributionsCount
    }
  }
}`;

const AUTHORED_REPO_FIELDS = `id
      name
      owner { login }
      isPrivate
      isFork
      languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
        edges { size node { name color } }
      }`;

/**
 * The viewer's pull requests, 100 per page; `$q` is `is:pr author:@me`, plus a `created:`
 * range when the results are split. GitHub returns at most 1000 results per search.
 */
export const PR_SEARCH_QUERY = `query($q: String!, $after: String) {
  search(type: ISSUE, query: $q, first: 100, after: $after) {
    issueCount
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on PullRequest {
        repository {
          ${AUTHORED_REPO_FIELDS}
        }
      }
    }
  }
  rateLimit { remaining }
}`;

/** Repos the viewer committed to in one year; `from`/`to` as in `YEAR_QUERY`. */
export const AUTHORED_YEAR_QUERY = `query($from: DateTime!, $to: DateTime!) {
  viewer {
    contributionsCollection(from: $from, to: $to) {
      commitContributionsByRepository(maxRepositories: 100) {
        repository {
          ${AUTHORED_REPO_FIELDS}
        }
      }
    }
  }
  rateLimit { remaining }
}`;

/** The viewer's commits on a repo's default branch, 100 per page. */
export const HISTORY_QUERY = `query($id: ID!, $author: ID!, $after: String) {
  node(id: $id) {
    ... on Repository {
      defaultBranchRef {
        target {
          ... on Commit {
            history(first: 100, after: $after, author: { id: $author }) {
              pageInfo { hasNextPage endCursor }
              nodes { additions parents { totalCount } }
            }
          }
        }
      }
    }
  }
  rateLimit { remaining }
}`;

export interface RateLimit {
  rateLimit: { remaining: number } | null;
}

export interface PRSearchResponse extends RateLimit {
  search: {
    issueCount: number;
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    /** `null` where the token can't read the PR; `{}` for a non-PR result. */
    nodes: ({ repository?: AuthoredRepoNode | null } | null)[];
  };
}

export interface AuthoredYearResponse extends RateLimit {
  viewer: {
    contributionsCollection: {
      commitContributionsByRepository: ({ repository: AuthoredRepoNode | null } | null)[];
    };
  };
}

export interface HistoryResponse extends RateLimit {
  node: {
    defaultBranchRef?: {
      target: {
        history?: {
          pageInfo: { hasNextPage: boolean; endCursor: string | null };
          nodes: { additions: number; parents: { totalCount: number } }[];
        };
      } | null;
    } | null;
  } | null;
}

export interface UserResponse {
  viewer: {
    id: string;
    login: string;
    name: string | null;
    createdAt: string;
    followers: { totalCount: number };
    contributionsCollection: {
      totalCommitContributions: number;
      totalPullRequestContributions: number;
      totalIssueContributions: number;
      totalPullRequestReviewContributions: number;
      restrictedContributionsCount: number;
      contributionCalendar: {
        totalContributions: number;
        weeks: { contributionDays: { contributionCount: number }[] }[];
      };
      contributionYears: number[];
    };
  };
}

/** What authored mode needs to know about any repo, whoever owns it. */
export interface AuthoredRepoNode {
  id: string;
  name: string;
  owner: { login: string };
  isFork: boolean;
  isPrivate: boolean;
  languages: { edges: { size: number; node: { name: string; color: string | null } }[] } | null;
}

export interface RepoNode extends AuthoredRepoNode {
  stargazerCount: number;
  forkCount: number;
  primaryLanguage: { name: string } | null;
}

export interface ReposResponse {
  viewer: {
    repositories: {
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
      nodes: RepoNode[];
    };
  };
}

export interface YearResponse {
  viewer: {
    contributionsCollection: {
      contributionCalendar: { totalContributions: number };
      restrictedContributionsCount: number;
    };
  };
}
