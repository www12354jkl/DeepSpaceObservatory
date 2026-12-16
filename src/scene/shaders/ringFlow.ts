// Scale Keplerian angular velocity to 2.4°/s at the middle of the B ring.
// Integer harmonics remain continuous on either side of atan's branch cut.
export const ringFlow = /* glsl */ `
  float orbitalRate(float r) {
    float q = 1.74 / max(r, 1.);
    return .0418879 * q * sqrt(q);
  }
  // A narrow pack travels as a unit. Sampling speed at its centre prevents
  // adjacent pixels shearing into a flickering spiral after a long visit.
  float iceWake(float angle, float r, float lane, float width, float seconds, float phase) {
    float d = (r-lane)/width;
    float a = angle - seconds*orbitalRate(lane) + phase;
    float crest = .5 + .5*cos(12.*a + 1.4*sin(5.*a));
    float envelope = .65 + .35*sin(5.*a + phase);
    float tail = pow(.5 + .5*cos(12.*a + 1.4*sin(5.*a) + .85), 3.);
    return exp(-d*d) * envelope * (pow(crest, 24.) + .48*tail);
  }
  float iceGrain(float a, float r) {
    float strand = sin(17.*a + 75.*r) * sin(7.*a - 29.*r);
    float glint = pow(max(0., cos(39.*a + 91.*r)), 8.) * max(0., sin(5.*a + r*32.));
    return .74 * strand + glint;
  }
  // Crossfade overlapping intervals to bound the radial shear of the fine grain.
  float iceFlow(float angle, float r, float seconds) {
    float t = mod(seconds, 48.);
    float rate = orbitalRate(r);
    float first = iceGrain(angle - rate*t, r);
    float second = iceGrain(angle - rate*mod(t+24.,48.) + 1.7, r);
    return mix(first, second, .5+.5*cos(t*.130899694));
  }
`;
