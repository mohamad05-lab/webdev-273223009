const params = new URLSearchParams(window.location.search);
const errorMessage = document.querySelector('#login-error');

if (params.has('error') && errorMessage) {
  errorMessage.hidden = false;
}