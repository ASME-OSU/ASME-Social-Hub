// "Sign in with GitHub" for officers. Both values are public. Leave them empty and
// Settings offers only the personal access token form.
// Setup and handoff: docs/operations/github-sign-in.md
export const SIGN_IN={
  clientId:'Iv23limLN5ZZstjbKO0T',
  helperUrl:'https://script.google.com/macros/s/AKfycbwTdOilOjL_VF8aItFEH0SS-TB2TKMFTtlxSdPyFI2HZhCvajpuwxENLxqVpVWZCraPNw/exec',
  // GitHub returns people only to pages registered with the app, so the button
  // appears only on these. The second is the local preview.
  returnPages:['https://asme-osu.github.io/ASME-Social-Hub/','http://localhost:4395/'],
};
