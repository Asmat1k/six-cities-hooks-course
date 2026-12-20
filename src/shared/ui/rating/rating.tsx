interface RatingProps {
  value: number;
  large?: boolean;
  labeled?: boolean;
}

export function Rating({value, large = false, labeled = true}: RatingProps) {
  const stars = Math.round(value);
  const widthPercent = `${String(stars * 20)}%`;
  const className = large ? 'rating rating--large' : 'rating';

  return (
    <div
      className={className}
      aria-label={labeled ? `Rating ${String(stars)} of 5` : undefined}
      aria-hidden={labeled ? undefined : true}
    >
      <span className="rating__fill" style={{'--rating': widthPercent}} />
    </div>
  );
}
