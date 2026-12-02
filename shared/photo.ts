export const maxPhotoBytes = 384 * 1024
export const jpegPrefix = 'data:image/jpeg;base64,'

export function photoUrl(testId: string, photoId: string) {
  return '/api/tests/' + encodeURIComponent(testId) + '/photos/' + encodeURIComponent(photoId)
}

export function productPhotoUrl(productId: string, photoId: string) {
  return (
    '/api/products/' + encodeURIComponent(productId) + '/photos/' + encodeURIComponent(photoId)
  )
}

export function avatarUrl(userId: string, hash: string) {
  return '/api/users/' + encodeURIComponent(userId) + '/avatar/' + encodeURIComponent(hash)
}
