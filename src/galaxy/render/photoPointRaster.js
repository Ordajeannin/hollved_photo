// The GPU clamps sprites to its minimum diameter. For the new fine sizes,
// approximate coverage below that limit by dimming the remaining pixel.
// The second component keeps the earlier 50–175% settings unchanged.
export default `
  uniform vec2 uPhotoPointRaster;
  float photoPointCoverage(float diameter) {
    return clamp(diameter / uPhotoPointRaster.x, uPhotoPointRaster.y, 1.0);
  }
`;
