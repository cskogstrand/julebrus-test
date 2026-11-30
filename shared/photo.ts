export const maxPhotoBytes = 384 * 1024
export const jpegPrefix = 'data:image/jpeg;base64,'

export function photoUrl(testId: string, photoId: string) {
  return '/api/tests/' + encodeURIComponent(testId) + '/photos/' + encodeURIComponent(photoId)
}
