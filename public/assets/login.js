const params = new URLSearchParams(window.location.search);
const errorMessage = document.querySelector('#login-error');
const googleErrorMessage = document.querySelector('#google-error');
const googleLinkConfirmation = document.querySelector('#google-link-confirmation');
const signOutMessage = document.querySelector('#sign-out-message');

if (params.has('error') && errorMessage) {
  errorMessage.hidden = false;
}

if (params.has('signed_out') && signOutMessage) {
  signOutMessage.hidden = false;
}

if (params.has('google_link') && googleLinkConfirmation) {
  googleLinkConfirmation.hidden = false;
}

const googleErrors = {
  cancelled: 'Google sign-in was cancelled.',
  invalid: 'Google sign-in could not be verified. Try again.',
  not_linkable: 'No existing account with a verified matching email could be linked.',
  confirmation: 'That password did not confirm account ownership. Try again.',
  already_linked: 'This account or Google identity is already linked.',
};
const googleError = params.get('google_error');
if (googleError && Object.hasOwn(googleErrors, googleError) && googleErrorMessage) {
  googleErrorMessage.textContent = googleErrors[googleError];
  googleErrorMessage.hidden = false;
}